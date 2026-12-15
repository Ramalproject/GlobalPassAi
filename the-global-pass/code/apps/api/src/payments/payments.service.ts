import { NotifyService } from '../mail/notify.service';
import { BadGatewayException, ConflictException, ForbiddenException, Injectable, Logger, UnprocessableEntityException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { CasesService } from '../cases/cases.service';
import { AuditService } from '../common/audit.service';
import { isAdmin, type Principal } from '../common/principal';
import { env } from '../config/env';
import { CaseEvent, Payment } from '../database/models';
import { createProvider, type PaymentProvider, type ProviderResult } from './providers';

const money = (minor: number, currency: string): string => `${currency} ${(minor / 100).toFixed(2)}`;

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly provider: PaymentProvider = createProvider(env());

  constructor(
    @InjectModel(Payment) private readonly payments: typeof Payment,
    @InjectModel(CaseEvent) private readonly events: typeof CaseEvent,
    private readonly cases: CasesService,
    private readonly audit: AuditService,
    private readonly notify: NotifyService,
  ) {}

  /** Fees and payment state of a case, for anyone who may see the case. */
  async state(p: Principal, caseId: string) {
    return (await this.cases.view(p, caseId)).payment;
  }

  /**
   * Starts a payment and returns the address of the gateway's hosted page.
   * The amount comes from our fees on the server; nothing the browser sends can change it.
   */
  async checkout(p: Principal, caseId: string): Promise<{ url: string; provider: string }> {
    const c = await this.cases.loadEditable(p, caseId);
    const view = await this.cases.view(p, caseId);
    const fee = view.payment;
    if (!fee.required) throw new ConflictException('This service has no fee to pay.');
    if (fee.status === 'paid') throw new ConflictException('The fees for this application are already paid.');
    if (!fee.canPay) throw new UnprocessableEntityException('Upload the documents, save the forms and sign the consent before paying.');

    // One open attempt per case: an older unpaid attempt can no longer complete.
    await this.payments.update({ status: 'expired' }, { where: { tenantId: c.row.tenantId, caseId: c.row.id, status: 'pending' } });
    const row = await this.payments.create({
      tenantId: c.row.tenantId, caseId: c.row.id, clientId: c.row.clientId, provider: this.provider.name,
      currency: fee.currency, governmentMinor: fee.government, processingMinor: fee.processing, amountMinor: fee.total,
    });
    const web = env().WEB_URL.replace(/\/$/, '');
    try {
      const { ref, url } = await this.provider.create({
        paymentId: row.id, caseId: c.row.id, currency: fee.currency,
        lines: [
          { name: `Government fee: ${c.service.name}`, amount: fee.government },
          { name: `Processing fee: ${c.service.name}`, amount: fee.processing },
        ].filter((l) => l.amount > 0),
        description: `${c.service.name} application fees`,
        customer: { name: view.client.name, email: view.client.email },
        returnUrl: `${web}/cases/${c.row.id}?payment=return`,
        cancelUrl: `${web}/cases/${c.row.id}?payment=cancelled`,
      });
      await row.update({ providerRef: ref });
      await this.cases.log(c.row, p, 'payment', `Payment of ${money(fee.total, fee.currency)} started`);
      return { url, provider: this.provider.name };
    } catch (err) {
      await row.update({ status: 'failed' });
      this.logger.error(`checkout failed for payment ${row.id}: ${err instanceof Error ? err.message : 'unknown error'}`);
      throw new BadGatewayException('The payment provider could not be reached. Try again in a moment.');
    }
  }

  /** Marks a payment as paid, once, and only if the gateway reports the exact amount that was asked for. */
  private async settle(row: Payment, result: ProviderResult): Promise<boolean> {
    if (!result.paid) return false;
    if (result.amount !== row.amountMinor || result.currency.toUpperCase() !== row.currency) {
      this.logger.error(`payment ${row.id}: gateway reported ${result.currency} ${result.amount}, expected ${row.currency} ${row.amountMinor}`);
      return false;
    }
    // The status in the WHERE clause makes this atomic: a webhook and a browser return cannot both record the payment.
    const [changed] = await this.payments.update({ status: 'paid', paidAt: new Date() }, { where: { id: row.id, status: ['pending', 'expired'] } });
    if (changed !== 1) return false;
    await this.events.create({ tenantId: row.tenantId, caseId: row.caseId, eventKey: 'payment', text: `Fees paid: ${money(row.amountMinor, row.currency)}`, actorKind: 'system', actorId: null });
    await this.audit.record({ action: 'payment.paid', tenantId: row.tenantId, entity: 'payment', entityId: row.id, meta: { provider: row.provider, amountMinor: row.amountMinor, currency: row.currency } });
    void this.notify.paid(await row.reload());
    return true;
  }

  /** Called when the client comes back from the gateway: asks the gateway directly, so it works even if the webhook is late. */
  async confirm(p: Principal, caseId: string) {
    const c = await this.cases.load(p, caseId);
    const row = await this.payments.findOne({ where: { tenantId: c.row.tenantId, caseId: c.row.id, status: 'pending', provider: this.provider.name }, order: [['createdAt', 'DESC']] });
    if (row?.providerRef) {
      try {
        await this.settle(row, await this.provider.lookup(row.providerRef, { amount: row.amountMinor, currency: row.currency }));
      } catch (err) {
        this.logger.warn(`lookup failed for payment ${row.id}: ${err instanceof Error ? err.message : 'unknown error'}`);
      }
    }
    return this.state(p, caseId);
  }

  /** Signed message from the gateway. There is no signed-in caller: the signature is the proof. */
  async webhook(providerName: string, raw: Buffer | undefined, headers: Record<string, string | string[] | undefined>): Promise<{ received: true }> {
    if (providerName !== this.provider.name || !raw?.length) throw new ForbiddenException('Unknown webhook');
    const result = this.provider.webhook(raw, headers);
    if (result) {
      const row = await this.payments.findOne({ where: { provider: this.provider.name, providerRef: result.ref } });
      if (row) await this.settle(row, result);
    }
    return { received: true };
  }

  /** Staff record money received outside the gateway (cash, bank transfer). */
  async recordManual(p: Principal, caseId: string, note?: string) {
    if (!isAdmin(p)) throw new ForbiddenException('Only the super admin or an admin can record a payment.');
    const c = await this.cases.load(p, caseId);
    const fee = (await this.cases.view(p, caseId)).payment;
    if (!fee.required) throw new ConflictException('This service has no fee to pay.');
    if (fee.status === 'paid') throw new ConflictException('The fees for this application are already paid.');
    await this.payments.update({ status: 'expired' }, { where: { tenantId: c.row.tenantId, caseId: c.row.id, status: 'pending' } });
    const row = await this.payments.create({
      tenantId: c.row.tenantId, caseId: c.row.id, clientId: c.row.clientId, provider: 'manual', providerRef: null,
      currency: fee.currency, governmentMinor: fee.government, processingMinor: fee.processing, amountMinor: fee.total,
      status: 'paid', paidAt: new Date(), note: note?.trim() || null,
    });
    await this.cases.log(c.row, p, 'payment', `Fees recorded as paid by The Global Pass: ${money(fee.total, fee.currency)}`);
    await this.audit.record({ action: 'payment.recorded', principal: p, entity: 'payment', entityId: row.id, meta: { amountMinor: fee.total, currency: fee.currency } });
    return this.state(p, caseId);
  }
}
