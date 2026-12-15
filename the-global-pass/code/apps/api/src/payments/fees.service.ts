import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { catalog, COUNTRY_CURRENCY, getService, type Currency, type Service } from '@firmli/visa-core';
import { AuditService } from '../common/audit.service';
import type { Principal } from '../common/principal';
import { Payment, ServiceFee, type Case } from '../database/models';
import type { SetFeeDto } from './dto';

/** The fees of one service for one agency. Amounts are in minor units (cents). */
export interface FeeQuote {
  serviceId: string;
  currency: Currency;
  government: number;
  /** The processing fee that applies to this quote: the agent fee for an application that came through an agent. */
  processing: number;
  /** Processing fee for applications through an agent, or null when it is the same as for students. */
  agentProcessing: number | null;
  total: number;
  /** "agency": set by this portal. "catalogue": the government fee from the shared catalogue. "none": no fee recorded. */
  source: 'agency' | 'catalogue' | 'none';
  note: string | null;
  /** Government fee from the shared catalogue, or null when the catalogue has no figure. Shown so the portal can go back to it. */
  catalogueGovernment: number | null;
  catalogueCurrency: Currency | null;
}

@Injectable()
export class FeesService {
  constructor(
    @InjectModel(ServiceFee) private readonly fees: typeof ServiceFee,
    @InjectModel(Payment) private readonly payments: typeof Payment,
    private readonly audit: AuditService,
  ) {}

  private build(service: Service, own: ServiceFee | undefined | null, viaAgent = false): FeeQuote {
    const base = { catalogueGovernment: service.governmentFee?.amount ?? null, catalogueCurrency: service.governmentFee?.currency ?? null };
    if (own) {
      const processing = viaAgent && own.agentProcessingMinor != null ? own.agentProcessingMinor : own.processingMinor;
      return { ...base, serviceId: service.id, currency: own.currency, government: own.governmentMinor, processing, agentProcessing: own.agentProcessingMinor, total: own.governmentMinor + processing, source: 'agency', note: own.governmentMinor === service.governmentFee?.amount ? (service.governmentFee.note ?? null) : null };
    }
    const g = service.governmentFee;
    if (g) return { ...base, serviceId: service.id, currency: g.currency, government: g.amount, processing: 0, agentProcessing: null, total: g.amount, source: 'catalogue', note: g.note ?? null };
    return { ...base, serviceId: service.id, currency: COUNTRY_CURRENCY[service.countryId], government: 0, processing: 0, agentProcessing: null, total: 0, source: 'none', note: null };
  }

  /** viaAgent: the application came through an agent, so the agent processing fee applies where one is set. */
  async quote(tenantId: string, service: Service, viaAgent = false): Promise<FeeQuote> {
    return this.build(service, await this.fees.findOne({ where: { tenantId, serviceId: service.id } }), viaAgent);
  }

  async list(tenantId: string, countryId?: string, viaAgent = false): Promise<FeeQuote[]> {
    const own = new Map((await this.fees.findAll({ where: { tenantId } })).map((f) => [f.serviceId, f]));
    return catalog.services.filter((s) => !countryId || s.countryId === countryId).map((s) => this.build(s, own.get(s.id), viaAgent));
  }

  private service(serviceId: string): Service {
    const service = getService(serviceId);
    if (!service) throw new NotFoundException('Service not found');
    return service;
  }

  one(tenantId: string, serviceId: string, viaAgent = false): Promise<FeeQuote> {
    return this.quote(tenantId, this.service(serviceId), viaAgent);
  }

  async set(p: Principal, serviceId: string, dto: SetFeeDto): Promise<FeeQuote> {
    const service = this.service(serviceId);
    const values = { currency: dto.currency, governmentMinor: Math.round(dto.governmentAmount * 100), processingMinor: Math.round(dto.processingAmount * 100), agentProcessingMinor: dto.agentProcessingAmount == null ? null : Math.round(dto.agentProcessingAmount * 100) };
    const existing = await this.fees.findOne({ where: { tenantId: p.tenantId, serviceId: service.id } });
    if (existing) await existing.update(values);
    else await this.fees.create({ tenantId: p.tenantId, serviceId: service.id, ...values });
    await this.audit.record({ action: 'fee.set', principal: p, entity: 'service', entityId: service.id, meta: values });
    return this.quote(p.tenantId, service);
  }

  /** Removes the portal's own fee, so the catalogue figure applies again. */
  async reset(p: Principal, serviceId: string): Promise<FeeQuote> {
    const service = this.service(serviceId);
    const removed = await this.fees.destroy({ where: { tenantId: p.tenantId, serviceId: service.id } });
    if (removed) await this.audit.record({ action: 'fee.reset', principal: p, entity: 'service', entityId: service.id });
    return this.quote(p.tenantId, service);
  }

  /** The completed payment of a case, if there is one. */
  paid(c: Case): Promise<Payment | null> {
    return this.payments.findOne({ where: { tenantId: c.tenantId, caseId: c.id, status: 'paid' }, order: [['paidAt', 'DESC']] });
  }
}
