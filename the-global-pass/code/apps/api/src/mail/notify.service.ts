import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { catalog, documentName, getCountry, getService, renderEmail, type EmailId } from '@firmli/visa-core';
import { Op } from 'sequelize';
import { env } from '../config/env';
import { Case, Lawyer, Payment, User } from '../database/models';
import { MailService } from '../verification/mail.service';

type Vars = Record<string, string | number | null | undefined>;
const first = (name: string | null | undefined): string => (name ?? '').trim().split(/\s+/)[0] ?? '';
const money = (minor: number, currency: string): string => `${currency} ${(minor / 100).toFixed(2)}`;
const day = (d: Date): string => d.toISOString().slice(0, 10);
const STATUS_WORDS: Record<string, string> = { submitted: 'with the lawyer for review', changes: 'changes requested by the lawyer', filed: 'filed with the authority' };

/**
 * Sends the portal's emails. Every method is safe to call without awaiting: a failure is logged
 * and never breaks the action that caused it. Emails say that something is waiting and link to the
 * portal; they do not carry documents, passport or bank details, or the text of a message.
 */
@Injectable()
export class NotifyService {
  private readonly logger = new Logger(NotifyService.name);

  constructor(
    private readonly mail: MailService,
    @InjectModel(User) private readonly users: typeof User,
    @InjectModel(Case) private readonly cases: typeof Case,
    @InjectModel(Lawyer) private readonly lawyers: typeof Lawyer,
  ) {}

  /** Renders one template and sends it. Returns false when it could not be sent. path is a page of the portal; an absolute link is used as it is. */
  async send(id: EmailId, to: string | null | undefined, vars: Vars, path?: string): Promise<boolean> {
    if (!to) return false;
    try {
      const web = env().WEB_URL.replace(/\/$/, '');
      const mail = renderEmail(id, vars, { link: path ? (/^https?:\/\//.test(path) ? path : `${web}${path}`) : undefined, logoUrl: `${web}/logo.png` });
      await this.mail.send({ to, ...mail });
      return true;
    } catch (err) {
      this.logger.warn(`Email ${id} was not sent: ${err instanceof Error ? err.message : 'unknown error'}`);
      return false;
    }
  }

  private async run(what: string, fn: () => Promise<void>): Promise<void> {
    try { await fn(); } catch (err) { this.logger.warn(`${what}: ${err instanceof Error ? err.message : 'unknown error'}`); }
  }

  private async toTeam(tenantId: string, id: EmailId, vars: Vars, path: string): Promise<void> {
    const team = await this.users.findAll({ where: { tenantId, role: { [Op.in]: ['superadmin', 'admin'] }, status: 'active' }, attributes: ['email'] });
    await Promise.all(team.map((u) => this.send(id, u.email, vars, path)));
  }

  // ---------- accounts ----------

  /** A person registered themselves. A student is welcomed; an agent or a lawyer is told to wait, and the team is told to approve. */
  registered(user: User): Promise<void> {
    return this.run('registered', async () => {
      if (user.role === 'client') { await this.send('welcome', user.email, { 'first name': first(user.name) }, '/profile'); return; }
      if (user.role === 'agent') await this.send('agent_registration_received', user.email, { 'agent name': first(user.name), 'agent company': user.company });
      else await this.send('lawyer_registration_received', user.email, { 'lawyer name': first(user.name) });
      await this.toTeam(user.tenantId, 'registration_to_approve', { name: user.name, 'agent or lawyer': user.role === 'agent' ? 'agent' : 'lawyer', 'agent company, or licence type and number': user.company, email: user.email, mobile: user.phone }, user.role === 'agent' ? '/partners' : '/lawyers');
    });
  }

  studentAdded(student: User, agentId: string): Promise<void> {
    return this.run('studentAdded', async () => {
      const agent = await this.users.findOne({ where: { id: agentId, tenantId: student.tenantId } });
      await this.send('account_created_by_agent', student.email, { 'first name': first(student.name), 'agent company': agent?.company ?? agent?.name ?? 'Your agent', 'agent name': agent?.name ?? 'Your agent' }, '/login');
    });
  }

  agentApproved(user: User): Promise<void> {
    return this.run('agentApproved', async () => { await this.send('agent_approved', user.email, { 'agent name': first(user.name), 'agent company': user.company }, '/students'); });
  }

  lawyerApproved(user: User, countryId: string): Promise<void> {
    return this.run('lawyerApproved', async () => { await this.send('lawyer_approved', user.email, { 'lawyer name': first(user.name), country: getCountry(countryId)?.name ?? countryId }, '/cases'); });
  }

  // ---------- applications ----------

  private async context(caseId: string, tenantId: string) {
    const row = await this.cases.findOne({ where: { id: caseId, tenantId }, include: [User] });
    if (!row?.client) return null;
    const service = getService(row.serviceId), country = getCountry(row.countryId);
    const agent = row.client.agentId ? await this.users.findOne({ where: { id: row.client.agentId, tenantId, status: 'active' } }) : null;
    const lawyer = row.lawyerId ? await this.lawyers.findOne({ where: { id: row.lawyerId, tenantId }, include: [User] }) : null;
    const base: Vars = { 'first name': first(row.client.name), 'student name': row.client.name, 'service name': service?.name ?? row.serviceId, country: country?.name ?? row.countryId, authority: country?.authority ?? 'the authority', 'lawyer name': lawyer?.user?.name ?? 'the lawyer' };
    return { row, client: row.client, agent, lawyer, service, base, path: `/cases/${row.id}` };
  }

  /** A change of status: the student gets the email for it, their agent a short update, and the lawyer the review request. */
  caseEvent(kind: 'started' | 'submitted' | 'changes' | 'filed', caseId: string, tenantId: string, extra: { byAgent?: boolean } = {}): Promise<void> {
    return this.run(`case ${kind}`, async () => {
      const c = await this.context(caseId, tenantId);
      if (!c) return;
      if (kind === 'started') {
        const forms = c.service ? c.service.forms.filter((code) => catalog.forms[code]?.filledBy === 'client').length : 0;
        await this.send('application_started', c.client.email, { ...c.base, 'by agent': extra.byAgent && c.agent ? `by ${c.agent.company ?? c.agent.name}` : '', 'documents count': c.service?.required.length ?? 0, 'forms count': forms }, c.path);
        return;
      }
      const id: EmailId = kind === 'submitted' ? 'application_submitted' : kind === 'changes' ? 'changes_requested' : 'application_filed';
      await this.send(id, c.client.email, { ...c.base, date: day(c.row.filedAt ?? new Date()), 'file number': c.row.externalRef }, c.path);
      if (c.agent) await this.send('agent_update', c.agent.email, { ...c.base, 'agent name': first(c.agent.name), status: STATUS_WORDS[kind] }, c.path);
      if (kind === 'submitted' && c.lawyer?.user) await this.send('ready_for_review', c.lawyer.user.email, { ...c.base, 'lawyer name': first(c.lawyer.user.name) }, `${c.path}?tab=verify`);
    });
  }

  /** Tells the other side that a message is waiting. The message itself stays in the portal. */
  message(caseId: string, tenantId: string, fromSide: 'client' | 'lawyer', senderName: string): Promise<void> {
    return this.run('message', async () => {
      const c = await this.context(caseId, tenantId);
      if (!c) return;
      const to = fromSide === 'lawyer' ? [c.client, c.agent] : [c.lawyer?.user ?? null];
      for (const u of to) if (u) await this.send('new_message', u.email, { ...c.base, 'first name': first(u.name), 'sender name': senderName }, `${c.path}?tab=msg`);
    });
  }

  paid(payment: Payment): Promise<void> {
    return this.run('paid', async () => {
      const c = await this.context(payment.caseId, payment.tenantId);
      if (!c) return;
      await this.send('payment_receipt', c.client.email, { ...c.base, 'government fee': money(payment.governmentMinor, payment.currency), 'processing fee': money(payment.processingMinor, payment.currency), total: money(payment.amountMinor, payment.currency), date: day(payment.paidAt ?? new Date()), 'payment reference': payment.providerRef }, c.path);
    });
  }

  // ---------- compliance ----------

  /** A verdict on one document. allVerified is true when this verdict completed the set of required documents. */
  documentChecked(caseId: string, tenantId: string, docKey: string, result: 'verified' | 'rejected', note: string | null, allVerified: boolean): Promise<void> {
    return this.run('documentChecked', async () => {
      if (result === 'verified' && !allVerified) return;
      const c = await this.context(caseId, tenantId);
      if (!c) return;
      const id: EmailId = result === 'rejected' ? 'document_rejected' : 'documents_verified';
      const vars: Vars = { ...c.base, 'document name': documentName(docKey).toLowerCase(), reason: note, 'next step: forms, consent, payment or submit': 'Open your application to see the next step.' };
      await this.send(id, c.client.email, vars, `${c.path}?tab=docs`);
      if (c.agent) await this.send(id, c.agent.email, { ...vars, 'first name': first(c.agent.name) }, `${c.path}?tab=docs`);
    });
  }

  issuerAnswered(caseId: string, tenantId: string, docKey: string, issuerName: string, confirmed: boolean, note: string | null): Promise<void> {
    return this.run('issuerAnswered', async () => {
      const c = await this.context(caseId, tenantId);
      if (!c) return;
      await this.toTeam(tenantId, 'issuer_answered', { ...c.base, 'issuer name': issuerName, 'document name': documentName(docKey).toLowerCase(), 'confirmed or not confirmed': confirmed ? 'Confirmed' : 'Not confirmed', 'issuer note': note }, `${c.path}?tab=verify`);
    });
  }

  // ---------- team ----------

  conversationWaiting(tenantId: string, clientId: string): Promise<void> {
    return this.run('conversationWaiting', async () => {
      const client = await this.users.findOne({ where: { id: clientId, tenantId } });
      await this.toTeam(tenantId, 'conversation_waiting', { 'student name': client?.name ?? 'A student' }, '/conversations');
    });
  }
}
