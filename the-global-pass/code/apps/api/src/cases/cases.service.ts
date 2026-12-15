import { NotifyService } from '../mail/notify.service';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import {
  type AnswerMap, canTransition, caseSteps, catalog, clientForms, complianceFor, consentTerms, documentProgress, formDefinition, formStatus,
  getCountry, getService, isReady, pickLawyer, serviceFor, type CaseStatus, type Service,
} from '@firmli/visa-core';
import { Op, type WhereOptions } from 'sequelize';
import { isClientSide, isAdmin, isStaff, type Principal } from '../common/principal';
import { AnswerRow, Case, CaseEvent, CaseRequest, ClientDocument, Consent, Lawyer, User } from '../database/models';
import { env } from '../config/env';
import { ReaderService } from './reader.service';
import { ChecksService } from '../verification/checks.service';
import { FeesService } from '../payments/fees.service';
import type { CreateCaseDto, ListCasesDto, SignConsentDto } from './dto';

export type Side = 'lawyer' | 'client';

/** A case together with the things almost every operation needs. */
export interface LoadedCase { row: Case; service: Service; side: Side }

@Injectable()
export class CasesService {
  constructor(
    @InjectModel(Case) private readonly cases: typeof Case,
    @InjectModel(User) private readonly users: typeof User,
    @InjectModel(Lawyer) private readonly lawyers: typeof Lawyer,
    @InjectModel(ClientDocument) private readonly documents: typeof ClientDocument,
    @InjectModel(AnswerRow) private readonly answers: typeof AnswerRow,
    @InjectModel(Consent) private readonly consents: typeof Consent,
    @InjectModel(CaseEvent) private readonly events: typeof CaseEvent,
    @InjectModel(CaseRequest) private readonly requests: typeof CaseRequest,
    private readonly fees: FeesService,
    private readonly reader: ReaderService,
    private readonly checks: ChecksService,
    private readonly notify: NotifyService,
  ) {}

  // ---------- access ----------

  /** The lawyer profile of a signed-in lawyer, or null for everyone else. */
  private lawyerOf(p: Principal): Promise<Lawyer | null> {
    return p.kind === 'user' && p.role === 'lawyer' ? this.lawyers.findOne({ where: { userId: p.id, tenantId: p.tenantId, active: true } }) : Promise.resolve(null);
  }

  /**
   * Row-level rule, applied to every read and write:
   * a client sees their own cases, an agent the cases of the students they added, a lawyer the cases of their own country,
   * staff and integrations see everything.
   */
  private async visibility(p: Principal): Promise<WhereOptions<Case>> {
    const where: WhereOptions<Case> = { tenantId: p.tenantId };
    if (p.kind !== 'user' || isAdmin(p)) return where;
    if (p.role === 'client') return { ...where, clientId: p.id };
    if (p.role === 'agent') {
      const students = await this.users.findAll({ where: { tenantId: p.tenantId, role: 'client', agentId: p.id }, attributes: ['id'] });
      return { ...where, clientId: { [Op.in]: students.map((s) => s.id) } };
    }
    const lawyer = await this.lawyerOf(p);
    if (!lawyer) throw new ForbiddenException('Your lawyer profile is not active.');
    return { ...where, countryId: lawyer.countryId };
  }

  /** Loads one case the caller may see. A case in another tenant or outside the caller's reach is reported as not found. */
  async load(p: Principal, id: string): Promise<LoadedCase> {
    const row = await this.cases.findOne({ where: { ...(await this.visibility(p)), id } as WhereOptions<Case>, include: [User, { model: Lawyer, include: [User] }] });
    const base = row ? getService(row.serviceId) : undefined;
    if (!row || !base) throw new NotFoundException('Case not found');
    const service = serviceFor(base, row.client?.nationality); // the checklist as it applies to this client's nationality
    return { row, service, side: isClientSide(p) ? 'client' : 'lawyer' }; // an agent works on the student's side
  }

  private assertClientSide(c: LoadedCase, p: Principal): void {
    if (c.side !== 'client' && !isStaff(p)) throw new ForbiddenException('Only the client, their agent or staff can do this.');
  }

  private assertEditable(c: LoadedCase): void {
    if (c.row.status === 'in_review' || c.row.status === 'filed') throw new ConflictException('This application has been submitted and can no longer be changed.');
  }

  async log(c: Case, p: Principal, eventKey: string, text: string): Promise<void> {
    await this.events.create({ tenantId: c.tenantId, caseId: c.id, eventKey, text: text.slice(0, 500), actorKind: p.kind, actorId: p.id });
  }

  // ---------- reads ----------

  async answerMap(c: Case): Promise<AnswerMap> {
    const rows = await this.answers.findAll({
      where: { tenantId: c.tenantId, clientId: c.clientId, [Op.or]: [{ answerKey: { [Op.notLike]: '%:%' } }, { answerKey: { [Op.like]: `${c.id}:%` } }] },
    });
    return Object.fromEntries(rows.map((r) => [r.answerKey, { value: r.value, confirmed: r.confirmed, source: r.source }]));
  }

  /** The lawyer who has, or would get, this case. Always from the case's own country. */
  private async lawyerFor(c: LoadedCase): Promise<Lawyer | null> {
    if (c.row.lawyer) return c.row.lawyer;
    const pool = await this.lawyers.findAll({ where: { tenantId: c.row.tenantId, countryId: c.row.countryId, active: true }, include: [User], order: [['createdAt', 'ASC']] });
    return pickLawyer(pool, c.service);
  }

  private lawyerView(l: Lawyer | null, countryId: string) {
    if (!l) return null;
    const role = catalog.agents[countryId]?.roles[l.roleIndex];
    return { id: l.id, name: l.user?.name ?? '', email: l.user?.email ?? '', role: role?.short ?? '', idLabel: role?.idLabel ?? '', licenceNumber: l.licenceNumber, practiceAreas: l.practiceAreas };
  }

  /** Everything a screen or an integration needs to show one case. */
  async view(p: Principal, id: string) {
    const c = await this.load(p, id);
    const { row, service } = c;
    const [docs, answers, consent, lawyer, unread, fee, paid] = await Promise.all([
      this.documents.findAll({ where: { tenantId: row.tenantId, clientId: row.clientId, docKey: [...service.required, ...service.optional] } }),
      this.answerMap(row),
      this.consents.findOne({ where: { tenantId: row.tenantId, caseId: row.id } }),
      this.lawyerFor(c),
      this.requests.count({
        where: {
          tenantId: row.tenantId, caseId: row.id,
          [Op.or]: [{ fromSide: { [Op.ne]: c.side }, requestSeenAt: null }, { fromSide: c.side, status: { [Op.ne]: 'open' }, replySeenAt: null }],
        },
      }),
      this.fees.quote(row.tenantId, service, !!row.client?.agentId),
      this.fees.paid(row),
    ]);
    const byKey = new Map(docs.map((d) => [d.docKey, d]));
    const checked = await this.checks.forClient(row.tenantId, row.clientId, docs, row.countryId, [...service.required, ...service.optional]);
    const staffView = c.side !== 'client';
    const doc = (key: string, required: boolean) => {
      const f = byKey.get(key);
      const k = checked.get(key)!;
      return { key, required, ...catalog.documents[key]!, file: f ? { id: f.id, fileName: f.fileName, mime: f.mime, size: f.size, uploadedAt: f.updatedAt } : null, read: this.reader.state(key, f),
        // The client sees the verdict and their own requests, not our working notes.
        check: { status: k.status, note: k.note, at: k.at, canAsk: k.canAsk, requests: k.requests.map((r) => ({ id: r.id, kind: r.kind, issuerName: r.issuerName, status: r.status, sentAt: r.sentAt, respondedAt: r.respondedAt })), ...(staffView ? { method: k.method, reference: k.reference, by: k.by } : {}) },
      };
    };
    const progress = documentProgress(service, byKey.keys());
    const forms = service.forms.map((code) => {
      const meta = catalog.forms[code]!;
      const status = formStatus(formDefinition(code, service), row.id, answers, { saved: row.savedForms.includes(code), skipped: row.skippedForms.includes(code) });
      return { code, title: meta.title, authority: meta.authority, officialUrl: meta.url, filledBy: meta.filledBy, online: meta.online, ...status };
    });
    const formsIncomplete = forms.filter((f) => f.filledBy === 'client' && !f.complete).length;
    const lawyerInfo = this.lawyerView(lawyer, row.countryId);
    const readiness = { documentsMissing: progress.missing.length, formsIncomplete, consentSigned: !!consent };
    // Verification covers every uploaded required document. Missing files are counted by documentsMissing.
    const unverified = service.required.filter((key) => byKey.has(key) && checked.get(key)!.status !== 'verified');
    const verification = {
      required: this.checks.required, unverified: unverified.map((key) => catalog.documents[key]?.name ?? key),
      verified: [...checked.values()].filter((v) => v.status === 'verified').length, pending: [...checked.values()].filter((v) => v.status === 'pending').length, rejected: [...checked.values()].filter((v) => v.status === 'rejected').length,
    };
    const complete = isReady(readiness) && (!verification.required || unverified.length === 0);
    // A payment that was made stays valid, with the amounts it was made for, even if The Global Pass changes its fees later.
    const due = paid ? { currency: paid.currency, government: paid.governmentMinor, processing: paid.processingMinor, total: paid.amountMinor } : { currency: fee.currency, government: fee.government, processing: fee.processing, total: fee.total };
    const editable = row.status === 'draft' || row.status === 'changes_requested';
    // An application submitted before The Global Pass set a fee is not asked to pay afterwards.
    const required = !!paid || (fee.total > 0 && editable);
    const payment = {
      required, ...due, note: fee.note,
      status: paid ? ('paid' as const) : required ? ('due' as const) : ('none' as const),
      paidAt: paid?.paidAt ?? null, paidVia: paid?.provider ?? null,
      /** Everything else is complete, so the fees can be paid now. */
      canPay: required && !paid && complete,
      testMode: env().PAYMENT_PROVIDER === 'mock',
    };
    return {
      id: row.id, status: row.status, externalRef: row.externalRef,
      service: { id: service.id, name: service.name, who: service.who, base: service.base },
      country: { id: row.countryId, name: getCountry(row.countryId)?.name ?? row.countryId, authority: getCountry(row.countryId)?.authority ?? '', processingUrl: getCountry(row.countryId)?.processingUrl ?? null },
      client: { id: row.clientId, name: row.client?.name ?? '', email: row.client?.email ?? '' },
      lawyer: lawyerInfo, lawyerAssigned: !!row.lawyerId,
      documents: [...service.required.map((k) => doc(k, true)), ...service.optional.map((k) => doc(k, false))],
      verification,
      reading: { enabled: this.reader.mode !== 'off', testMode: this.reader.mode === 'mock' },
      progress: { have: progress.have, total: progress.total, percent: progress.percent, missing: progress.missing },
      forms,
      consent: consent ? { signedName: consent.signedName, signedAt: consent.createdAt, terms: consent.terms } : null,
      consentTerms: consentTerms(lawyerInfo),
      payment,
      ready: complete && (!required || !!paid),
      steps: caseSteps({ service, status: row.status, ...readiness, lawyerName: lawyerInfo?.name ?? null }),
      compliance: complianceFor(service),
      unreadMessages: unread,
      createdAt: row.createdAt, submittedAt: row.submittedAt, filedAt: row.filedAt, updatedAt: row.updatedAt,
    };
  }

  async list(p: Principal, q: ListCasesDto) {
    const where: Record<string, unknown> = { ...((await this.visibility(p)) as Record<string, unknown>) };
    if (q.status) where.status = q.status;
    if (q.countryId) {
      if (where.countryId && where.countryId !== q.countryId) return { items: [], page: 1, pageSize: q.pageSize ?? 25, total: 0 };
      where.countryId = q.countryId;
    }
    if (q.clientId && where.clientId === undefined) where.clientId = q.clientId;
    else if (q.clientId && p.kind === 'user' && p.role === 'agent') where.clientId = { [Op.and]: [where.clientId, q.clientId] }; // one of the agent's own students
    if (q.externalRef) where.externalRef = q.externalRef;
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 25;
    const { rows, count } = await this.cases.findAndCountAll({
      where: where as WhereOptions<Case>, include: [User, { model: Lawyer, include: [User] }], order: [['updatedAt', 'DESC']], limit: pageSize, offset: (page - 1) * pageSize, distinct: true,
    });
    return {
      items: rows.map((r) => ({
        id: r.id, status: r.status, serviceId: r.serviceId, serviceName: getService(r.serviceId)?.name ?? r.serviceId, countryId: r.countryId, externalRef: r.externalRef,
        client: { id: r.clientId, name: r.client?.name ?? '', email: r.client?.email ?? '' },
        lawyer: r.lawyer ? { id: r.lawyer.id, name: r.lawyer.user?.name ?? '' } : null,
        createdAt: r.createdAt, submittedAt: r.submittedAt, filedAt: r.filedAt, updatedAt: r.updatedAt,
      })),
      page, pageSize, total: count,
    };
  }

  async timeline(p: Principal, id: string) {
    const c = await this.load(p, id);
    const rows = await this.events.findAll({ where: { tenantId: c.row.tenantId, caseId: c.row.id }, order: [['createdAt', 'DESC']], limit: 500 });
    return rows.map((e) => ({ id: e.id, key: e.eventKey, text: e.text, at: e.createdAt }));
  }

  // ---------- writes ----------

  async create(p: Principal, dto: CreateCaseDto) {
    const service = getService(dto.serviceId);
    if (!service) throw new BadRequestException('Unknown serviceId');
    const isClient = p.kind === 'user' && p.role === 'client';
    const isAgent = p.kind === 'user' && p.role === 'agent';
    if (!isClient && !isAgent && !isStaff(p)) throw new ForbiddenException('Lawyers cannot start an application for a client.');
    const clientId = isClient ? p.id : dto.clientId;
    if (!clientId) throw new BadRequestException('clientId is required');
    // An agent can start an application only for a student they added themselves.
    const client = await this.users.findOne({ where: { id: clientId, tenantId: p.tenantId, role: 'client', status: 'active', ...(isAgent ? { agentId: p.id } : {}) } });
    if (!client) throw new BadRequestException(isAgent ? 'Choose one of your own students.' : 'clientId is not an active client');
    if (await this.cases.findOne({ where: { tenantId: p.tenantId, clientId, serviceId: service.id } })) throw new ConflictException('This client already has an application for this service.');
    const row = await this.cases.create({ tenantId: p.tenantId, clientId, serviceId: service.id, countryId: service.countryId, externalRef: dto.externalRef ?? null, savedForms: [], skippedForms: [] });
    await this.log(row, p, 'start', 'Application started');
    await this.reader.prefill(row, client);
    void this.notify.caseEvent('started', row.id, row.tenantId, { byAgent: isAgent });
    return this.view(p, row.id);
  }

  private async move(c: LoadedCase, to: CaseStatus, patch: Partial<Case>): Promise<void> {
    if (!canTransition(c.row.status, to)) throw new ConflictException(`An application that is "${c.row.status}" cannot become "${to}".`);
    // The status in the WHERE clause makes the change atomic: two simultaneous submits cannot both succeed.
    const [changed] = await this.cases.update({ ...patch, status: to }, { where: { id: c.row.id, tenantId: c.row.tenantId, status: c.row.status } });
    if (changed !== 1) throw new ConflictException('This application was changed by someone else. Reload and try again.');
  }

  /** Client submits. The case goes to the lawyer of its country who covers its practice area. */
  async submit(p: Principal, id: string) {
    const c = await this.load(p, id);
    this.assertClientSide(c, p);
    const view = await this.view(p, id);
    if (!view.ready) {
      throw new UnprocessableEntityException({
        message: 'The application is not complete.',
        documentsMissing: view.progress.missing, formsIncomplete: view.forms.filter((f) => f.filledBy === 'client' && !f.complete).map((f) => f.code), consentSigned: !!view.consent,
        documentsUnverified: view.verification.required ? view.verification.unverified : [],
        feesPaid: view.payment.status !== 'due',
      });
    }
    const lawyer = await this.lawyerFor(c);
    await this.move(c, 'in_review', { lawyerId: lawyer?.id ?? null, submittedAt: new Date() });
    const country = getCountry(c.row.countryId)?.name ?? c.row.countryId;
    await this.log(c.row, p, lawyer ? 'assigned' : 'sent', lawyer ? `Application submitted. Assigned automatically to ${lawyer.user?.name ?? 'a lawyer'}` : `Application submitted. No lawyer is registered for ${country} yet`);
    void this.notify.caseEvent('submitted', c.row.id, c.row.tenantId);
    return this.view(p, id);
  }

  private async assertReviewer(c: LoadedCase, p: Principal): Promise<void> {
    if (isClientSide(p)) throw new ForbiddenException('Only a lawyer or staff can do this.');
    if (p.kind === 'user' && p.role === 'lawyer' && (await this.lawyerOf(p))?.countryId !== c.row.countryId) throw new ForbiddenException('You are not registered for this country.');
  }

  async requestChanges(p: Principal, id: string) {
    const c = await this.load(p, id);
    await this.assertReviewer(c, p);
    await this.move(c, 'changes_requested', {});
    await this.log(c.row, p, 'changes', 'Reviewer requested changes');
    void this.notify.caseEvent('changes', c.row.id, c.row.tenantId);
    return this.view(p, id);
  }

  /** Marks the case as filed with the authority. Needs a lawyer of that country on the case. */
  async file(p: Principal, id: string) {
    const c = await this.load(p, id);
    await this.assertReviewer(c, p);
    if (!c.row.lawyerId) {
      const lawyer = await this.lawyerFor(c);
      if (!lawyer) throw new UnprocessableEntityException(`No lawyer is registered for ${getCountry(c.row.countryId)?.name ?? c.row.countryId}. Add one before filing.`);
      await c.row.update({ lawyerId: lawyer.id });
    }
    await this.move(c, 'filed', { filedAt: new Date() });
    await this.log(c.row, p, 'filed', `Approved and filed with ${getCountry(c.row.countryId)?.authority ?? 'the authority'}`);
    void this.notify.caseEvent('filed', c.row.id, c.row.tenantId);
    return this.view(p, id);
  }

  async signConsent(p: Principal, id: string, dto: SignConsentDto, ip: string | null) {
    const c = await this.load(p, id);
    if (c.side !== 'client') throw new ForbiddenException('Only the client can sign the consent.');
    this.assertEditable(c);
    if (!dto.accepted) throw new BadRequestException('Every statement must be accepted.');
    const lawyer = await this.lawyerFor(c);
    const terms = consentTerms(this.lawyerView(lawyer, c.row.countryId));
    await this.consents.upsert({ tenantId: c.row.tenantId, caseId: c.row.id, signedName: dto.signedName.trim(), terms, lawyerId: lawyer?.id ?? null, ip });
    await this.log(c.row, p, 'consent', `Consent signed by ${dto.signedName.trim()}`);
    return this.view(p, id);
  }

  async withdrawConsent(p: Principal, id: string) {
    const c = await this.load(p, id);
    if (c.side !== 'client') throw new ForbiddenException('Only the client can withdraw the consent.');
    this.assertEditable(c);
    const removed = await this.consents.destroy({ where: { tenantId: c.row.tenantId, caseId: c.row.id } });
    if (removed) await this.log(c.row, p, 'consent', 'Consent withdrawn');
    return this.view(p, id);
  }

  /** Used by the forms and documents services, which share the same lock rule. */
  async loadEditable(p: Principal, id: string): Promise<LoadedCase> {
    const c = await this.load(p, id);
    this.assertClientSide(c, p);
    this.assertEditable(c);
    return c;
  }

  clientFormCodes = (service: Service): string[] => clientForms(service);
}
