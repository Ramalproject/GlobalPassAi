import { NotifyService } from '../mail/notify.service';
import { BadRequestException, ConflictException, ForbiddenException, GoneException, Injectable, Logger, NotFoundException, PayloadTooLargeException, UnsupportedMediaTypeException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { autoChecks, catalog, getCountry, getService, ISSUER_KINDS, renderEmail, serviceFor, verifyMethod, type IssuerKind, type Service } from '@firmli/visa-core';
import { createHash, randomBytes } from 'node:crypto';
import { Op } from 'sequelize';
import { isAdmin, isClientSide, type Principal } from '../common/principal';
import { env } from '../config/env';
import { Case, CaseEvent, ClientDocument, DocumentCheck, Issuer, Tenant, User, VerificationRequest, VerificationShare } from '../database/models';
import { cleanName, sniff } from '../cases/documents.service';
import { CasesService, type LoadedCase } from '../cases/cases.service';
import { StorageService } from '../cases/storage.service';
import { ChecksService } from './checks.service';
import type { AskIssuerDto, IssuerAnswerDto, IssuerDto, RecordCheckDto, ShareReportDto } from './dto';
import { MailService } from './mail.service';

const LINK_DAYS = 14;
const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');
const docName = (key: string): string => catalog.documents[key]?.name ?? key;

/**
 * Verifying documents before a lawyer sees the application.
 * A verdict is recorded by staff, or follows from an issuer's answer to an emailed request.
 * Nothing here proves a document genuine by itself: it records who confirmed what, how and when, against the exact file.
 */
@Injectable()
export class VerificationService {
  private readonly logger = new Logger(VerificationService.name);

  constructor(
    private readonly cases: CasesService,
    private readonly checksState: ChecksService,
    private readonly storage: StorageService,
    private readonly mail: MailService,
    @InjectModel(DocumentCheck) private readonly checks: typeof DocumentCheck,
    @InjectModel(VerificationRequest) private readonly requests: typeof VerificationRequest,
    @InjectModel(Issuer) private readonly issuers: typeof Issuer,
    @InjectModel(ClientDocument) private readonly documents: typeof ClientDocument,
    @InjectModel(Case) private readonly caseRows: typeof Case,
    @InjectModel(CaseEvent) private readonly events: typeof CaseEvent,
    @InjectModel(User) private readonly users: typeof User,
    @InjectModel(Tenant) private readonly tenants: typeof Tenant,
    @InjectModel(VerificationShare) private readonly shares: typeof VerificationShare,
    private readonly notify: NotifyService,
  ) {}

  private staff(p: Principal): void {
    if (!isAdmin(p)) throw new ForbiddenException('Only the super admin or an admin verifies documents.');
  }

  private async document(c: LoadedCase, docKey: string): Promise<ClientDocument> {
    if (![...c.service.required, ...c.service.optional].includes(docKey)) throw new NotFoundException('This document is not on the checklist of this application.');
    const row = await this.documents.findOne({ where: { tenantId: c.row.tenantId, clientId: c.row.clientId, docKey } });
    if (!row) throw new NotFoundException('No file has been uploaded for this document.');
    return row;
  }

  private async setCheck(doc: ClientDocument, values: { result: 'verified' | 'rejected'; method: string; reference: string | null; note: string | null; checkedBy: string | null; checkedByName: string }): Promise<void> {
    // A new verdict starts without evidence: what backed the old one does not back this one.
    const old = await this.checks.findOne({ where: { tenantId: doc.tenantId, clientId: doc.clientId, docKey: doc.docKey } });
    if (old?.evidenceKey) await this.storage.remove(old.evidenceKey).catch(() => undefined);
    await this.checks.upsert({ tenantId: doc.tenantId, clientId: doc.clientId, docKey: doc.docKey, sha256: doc.sha256, ...values, evidenceKey: null, evidenceName: null, evidenceMime: null, evidenceSize: null });
  }

  // ---------- staff ----------

  /** Records the verdict on one uploaded file, with what proves it. */
  async record(p: Principal, caseId: string, docKey: string, dto: RecordCheckDto) {
    this.staff(p);
    const c = await this.cases.load(p, caseId);
    const doc = await this.document(c, docKey);
    if (dto.result === 'rejected' && !dto.note) throw new BadRequestException('Say what is wrong, so the client knows what to replace.');
    const me = await this.users.findOne({ where: { id: p.id, tenantId: p.tenantId } });
    await this.setCheck(doc, { result: dto.result, method: verifyMethod(docKey, c.row.countryId).id, reference: dto.reference, note: dto.note || null, checkedBy: p.id, checkedByName: me?.name ?? 'Staff' });
    await this.cases.log(c.row, p, 'verify', `${docName(docKey)} ${dto.result === 'verified' ? 'verified' : 'rejected'}${dto.result === 'rejected' ? `: ${dto.note}` : ''}`);
    const report = await this.report(p, caseId);
    // "All verified" is announced once: when this verdict completed the required documents.
    const required = report.items.filter((i) => i.required);
    void this.notify.documentChecked(c.row.id, c.row.tenantId, docKey, dto.result, dto.note || null, required.length > 0 && required.every((i) => i.status === 'verified') && c.service.required.includes(docKey));
    return report;
  }

  /** The report of one application: for each uploaded document the file, the method, the automatic checks, the verdict and its proof. */
  private async compose(row: Case, service: Service) {
    const keys = [...service.required, ...service.optional];
    const docs = await this.documents.findAll({ where: { tenantId: row.tenantId, clientId: row.clientId, docKey: { [Op.in]: keys } } });
    const state = await this.checksState.forClient(row.tenantId, row.clientId, docs, row.countryId, keys);
    const byKey = new Map(docs.map((d) => [d.docKey, d]));
    const items = keys.filter((k) => byKey.has(k)).map((key) => {
      const d = byKey.get(key)!;
      return {
        key, name: docName(key), required: service.required.includes(key),
        file: { fileName: d.fileName, size: d.size, sha256: d.sha256, uploadedAt: d.updatedAt },
        how: verifyMethod(key, row.countryId),
        auto: autoChecks(key, d.readStatus === 'done' ? d.readValues : null),
        ...state.get(key)!,
      };
    });
    const count = (s: string): number => items.filter((i) => i.status === s).length;
    return {
      caseId: row.id, service: service.name, country: getCountry(row.countryId)?.name ?? row.countryId,
      summary: { uploaded: items.length, verified: count('verified'), pending: count('pending'), rejected: count('rejected'), complete: items.length > 0 && count('verified') === items.length },
      items,
    };
  }

  private async activeShare(tenantId: string, caseId: string): Promise<VerificationShare | null> {
    return this.shares.findOne({ where: { tenantId, caseId, revokedAt: null, expiresAt: { [Op.gt]: new Date() } }, order: [['createdAt', 'DESC']] });
  }

  /** The verification report for staff and the case's lawyer, with the QR link if one is active. */
  async report(p: Principal, caseId: string) {
    if (isClientSide(p)) throw new ForbiddenException('The verification report is for staff and the lawyer.');
    const c = await this.cases.load(p, caseId);
    const share = await this.activeShare(c.row.tenantId, c.row.id);
    return {
      ...(await this.compose(c.row, c.service)), client: c.row.client?.name ?? '', enforced: this.checksState.required, canVerify: isAdmin(p),
      share: share ? { url: `${env().WEB_URL}/report/${share.token}`, includeFiles: share.includeFiles, expiresAt: share.expiresAt, views: share.views, lastViewedAt: share.lastViewedAt } : null,
    };
  }

  // ---------- evidence ----------

  /** Attaches the file that backs a verdict: the bank's reply, a screenshot of the official check. */
  async attachEvidence(p: Principal, caseId: string, docKey: string, file: Express.Multer.File | undefined) {
    this.staff(p);
    const c = await this.cases.load(p, caseId);
    const doc = await this.document(c, docKey);
    const check = await this.checks.findOne({ where: { tenantId: doc.tenantId, clientId: doc.clientId, docKey } });
    if (!check || check.sha256 !== doc.sha256) throw new ConflictException('Record the verdict first, then attach its evidence.');
    if (!file?.buffer?.length) throw new BadRequestException('Attach one file in the "file" field.');
    if (file.size > env().MAX_UPLOAD_MB * 1024 * 1024) throw new PayloadTooLargeException(`Files can be at most ${env().MAX_UPLOAD_MB} MB.`);
    const mime = sniff(file.buffer);
    if (!mime) throw new UnsupportedMediaTypeException('Upload a PDF, JPEG, PNG or WebP file.');
    const oldKey = check.evidenceKey;
    await check.update({ evidenceKey: await this.storage.put(doc.tenantId, file.buffer), evidenceName: cleanName(file.originalname), evidenceMime: mime, evidenceSize: file.size });
    if (oldKey) await this.storage.remove(oldKey).catch(() => undefined);
    await this.cases.log(c.row, p, 'verify', `Evidence attached to the verification of ${docName(docKey)}`);
    return this.report(p, caseId);
  }

  private async evidenceOf(tenantId: string, clientId: string, docKey: string) {
    const [doc, check] = await Promise.all([
      this.documents.findOne({ where: { tenantId, clientId, docKey } }),
      this.checks.findOne({ where: { tenantId, clientId, docKey } }),
    ]);
    if (!doc || !check?.evidenceKey || check.sha256 !== doc.sha256) throw new NotFoundException('No evidence is attached to this document.');
    return { fileName: check.evidenceName ?? 'evidence', mime: check.evidenceMime ?? 'application/octet-stream', stream: this.storage.get(check.evidenceKey) };
  }

  async openEvidence(p: Principal, caseId: string, docKey: string) {
    if (isClientSide(p)) throw new ForbiddenException('Evidence is for staff and the lawyer.');
    const c = await this.cases.load(p, caseId);
    return this.evidenceOf(c.row.tenantId, c.row.clientId, docKey);
  }

  // ---------- the QR link ----------

  /** Creates the link behind the QR code. One link is active per application: a new one replaces the old. */
  async share(p: Principal, caseId: string, dto: ShareReportDto) {
    this.staff(p);
    const c = await this.cases.load(p, caseId);
    await this.shares.update({ revokedAt: new Date() }, { where: { tenantId: c.row.tenantId, caseId: c.row.id, revokedAt: null } });
    const days = dto.days ?? 90;
    await this.shares.create({ tenantId: c.row.tenantId, caseId: c.row.id, token: randomBytes(32).toString('base64url'), includeFiles: dto.includeFiles, expiresAt: new Date(Date.now() + days * 86_400_000), createdBy: p.id });
    await this.cases.log(c.row, p, 'verify', `QR code for the verification report created, valid ${days} days${dto.includeFiles ? ', with the documents' : ''}`);
    return this.report(p, caseId);
  }

  async revokeShare(p: Principal, caseId: string) {
    this.staff(p);
    const c = await this.cases.load(p, caseId);
    const [changed] = await this.shares.update({ revokedAt: new Date() }, { where: { tenantId: c.row.tenantId, caseId: c.row.id, revokedAt: null } });
    if (changed) await this.cases.log(c.row, p, 'verify', 'QR code for the verification report switched off');
    return this.report(p, caseId);
  }

  private async byShare(token: string): Promise<{ share: VerificationShare; row: Case; service: Service; client: User | null }> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new NotFoundException('This code is not valid.');
    const share = await this.shares.findOne({ where: { token } });
    if (!share) throw new NotFoundException('This code is not valid.');
    if (share.revokedAt) throw new GoneException('This code has been switched off by The Global Pass.');
    if (share.expiresAt < new Date()) throw new GoneException('This code has expired. Ask The Global Pass for a new one.');
    const row = await this.caseRows.findOne({ where: { id: share.caseId, tenantId: share.tenantId } });
    const base = row ? getService(row.serviceId) : undefined;
    if (!row || !base) throw new NotFoundException('This code is not valid.');
    const client = await this.users.findOne({ where: { id: row.clientId, tenantId: row.tenantId } });
    return { share, row, service: serviceFor(base, client?.nationality), client };
  }

  /** What an officer sees after scanning the code: every document with its verdict and proof. No sign-in. Each view is counted. */
  async sharedReport(token: string) {
    const { share, row, service, client } = await this.byShare(token);
    const [report, tenant] = await Promise.all([this.compose(row, service), this.tenants.findByPk(row.tenantId)]);
    await this.shares.increment('views', { where: { id: share.id } });
    await this.shares.update({ lastViewedAt: new Date() }, { where: { id: share.id } });
    return {
      agency: tenant?.name ?? '', client: client?.name ?? '', service: report.service, country: report.country, summary: report.summary,
      includeFiles: share.includeFiles, expiresAt: share.expiresAt, generatedAt: new Date(),
      items: report.items.map((d) => ({
        key: d.key, name: d.name, required: d.required, status: d.status, file: d.file, method: d.how.title, auto: d.auto,
        by: d.by, at: d.at, reference: d.reference, note: d.note, hasEvidence: !!d.evidence,
        answers: d.requests.filter((q) => q.status === 'confirmed' || q.status === 'denied').map((q) => ({ issuer: q.issuerName, status: q.status, responder: q.responder, at: q.respondedAt })),
      })),
    };
  }

  /** A document or its evidence, for a code that was created with the documents included. */
  async sharedFile(token: string, kind: 'document' | 'evidence', docKey: string) {
    const { share, row, service } = await this.byShare(token);
    if (!share.includeFiles) throw new ForbiddenException('This code shows the report only.');
    if (![...service.required, ...service.optional].includes(docKey)) throw new NotFoundException('Not found.');
    if (kind === 'evidence') return this.evidenceOf(row.tenantId, row.clientId, docKey);
    const doc = await this.documents.findOne({ where: { tenantId: row.tenantId, clientId: row.clientId, docKey } });
    if (!doc) throw new NotFoundException('Not found.');
    return { fileName: doc.fileName, mime: doc.mime, stream: this.storage.get(doc.storageKey) };
  }

  /** Open applications with documents still to verify, oldest first. */
  async queue(p: Principal) {
    this.staff(p);
    const open = await this.caseRows.findAll({ where: { tenantId: p.tenantId, status: { [Op.in]: ['draft', 'changes_requested'] } }, include: [User], order: [['updatedAt', 'ASC']], limit: 200 });
    if (!open.length) return [];
    const clientIds = [...new Set(open.map((c) => c.clientId))];
    const [docs, checks] = await Promise.all([
      this.documents.findAll({ where: { tenantId: p.tenantId, clientId: { [Op.in]: clientIds } } }),
      this.checks.findAll({ where: { tenantId: p.tenantId, clientId: { [Op.in]: clientIds } } }),
    ]);
    const checkOf = new Map(checks.map((k) => [`${k.clientId}:${k.docKey}`, k]));
    return open.map((c) => {
      const service = catalog.services.find((s) => s.id === c.serviceId);
      const keys = new Set([...(service?.required ?? []), ...(service?.optional ?? [])]);
      const mine = docs.filter((d) => d.clientId === c.clientId && keys.has(d.docKey));
      const status = mine.map((d) => ChecksService.status(d, checkOf.get(`${d.clientId}:${d.docKey}`)));
      return { caseId: c.id, client: c.client?.name ?? '', service: service?.name ?? c.serviceId, countryId: c.countryId, uploaded: mine.length, pending: status.filter((s) => s === 'pending').length, rejected: status.filter((s) => s === 'rejected').length, updatedAt: c.updatedAt };
    }).filter((x) => x.pending > 0);
  }

  async waiting(p: Principal) {
    return { count: isAdmin(p) ? (await this.queue(p)).reduce((n, x) => n + x.pending, 0) : 0 };
  }

  // ---------- issuer directory ----------

  listIssuers(p: Principal) {
    this.staff(p);
    return this.issuers.findAll({ where: { tenantId: p.tenantId }, order: [['name', 'ASC']], attributes: ['id', 'kind', 'name', 'email', 'createdAt'] });
  }

  /** Adds an issuer whose address The Global Pass has confirmed itself. Requests to this address are sent without waiting for staff. */
  async addIssuer(p: Principal, dto: IssuerDto) {
    this.staff(p);
    if (await this.issuers.findOne({ where: { tenantId: p.tenantId, email: dto.email } })) throw new ConflictException('This email address is already in the directory.');
    await this.issuers.create({ tenantId: p.tenantId, kind: dto.kind, name: dto.name, email: dto.email, createdBy: p.id });
    return this.listIssuers(p);
  }

  async removeIssuer(p: Principal, id: string) {
    this.staff(p);
    await this.issuers.destroy({ where: { id, tenantId: p.tenantId } });
    return this.listIssuers(p);
  }

  // ---------- requests to issuers ----------

  /**
   * Asks the issuer of a document to confirm it. If the address is in our directory the email goes out at once.
   * An address typed by the client could belong to anyone, so it waits until staff have confirmed it independently.
   */
  async ask(p: Principal, caseId: string, docKey: string, dto: AskIssuerDto) {
    if (p.kind === 'user' && p.role === 'lawyer') throw new ForbiddenException('Requests to issuers are made by the client, their agent or staff.');
    const c = await this.cases.load(p, caseId);
    const doc = await this.document(c, docKey);
    if (!(await this.checksState.forClient(c.row.tenantId, c.row.clientId, [doc], c.row.countryId, [docKey])).get(docKey)!.canAsk) throw new BadRequestException('This document is checked online with the authority, not by email.');
    const open = await this.requests.count({ where: { tenantId: c.row.tenantId, clientId: c.row.clientId, docKey, sha256: doc.sha256, status: { [Op.in]: ['draft', 'sent'] } } });
    if (open >= 5) throw new ConflictException('Five requests are already open for this document.');
    const known = await this.issuers.findOne({ where: { tenantId: c.row.tenantId, email: dto.email } });
    const row = await this.requests.create({
      tenantId: c.row.tenantId, clientId: c.row.clientId, caseId: c.row.id, docKey, sha256: doc.sha256,
      issuerKind: dto.kind, issuerName: known?.name ?? dto.name, issuerEmail: dto.email, reference: dto.reference || null, trusted: !!known, status: 'draft', createdBy: p.id,
    });
    await this.cases.log(c.row, p, 'verify', `Confirmation of ${docName(docKey)} requested from ${row.issuerName}`);
    if (known) await this.deliver(row, c.row);
    return this.cases.view(p, caseId);
  }

  private async deliver(row: VerificationRequest, c: Case): Promise<void> {
    const token = randomBytes(32).toString('base64url');
    const [tenant, client] = await Promise.all([this.tenants.findByPk(row.tenantId), this.users.findOne({ where: { id: row.clientId, tenantId: row.tenantId } })]);
    const expiresAt = new Date(Date.now() + LINK_DAYS * 86_400_000);
    await row.update({ tokenHash: hashToken(token), status: 'sent', sentAt: new Date(), expiresAt });
    const agency = tenant?.name ?? 'The Global Pass';
    try {
      const mail = renderEmail('issuer_request', {
        'issuer name': row.issuerName, 'student name': client?.name ?? 'our client', 'document name': docName(row.docKey).toLowerCase(),
        'reference note': row.reference ? `(reference: ${row.reference})` : '', 'expiry date': expiresAt.toISOString().slice(0, 10),
      }, { link: `${env().WEB_URL}/verify/${token}`, logoUrl: `${env().WEB_URL}/logo.png`, brand: agency });
      await this.mail.send({ to: row.issuerEmail, ...mail });
    } catch (err) {
      await row.update({ status: 'draft', tokenHash: null, sentAt: null, expiresAt: null });
      this.logger.warn(`Sending request ${row.id} failed: ${err instanceof Error ? err.message : 'unknown error'}`);
      throw new BadRequestException('The email could not be sent. Check the mail settings and try again.');
    }
    await this.events.create({ tenantId: c.tenantId, caseId: c.id, eventKey: 'verify', text: `Confirmation request emailed to ${row.issuerName}`, actorKind: 'system', actorId: null });
  }

  private async request(p: Principal, id: string): Promise<{ row: VerificationRequest; c: Case }> {
    this.staff(p);
    const row = await this.requests.findOne({ where: { id, tenantId: p.tenantId } });
    const c = row ? await this.caseRows.findOne({ where: { id: row.caseId, tenantId: p.tenantId } }) : null;
    if (!row || !c) throw new NotFoundException('Request not found.');
    return { row, c };
  }

  /** Staff confirm the address is really the issuer's, and the email goes out. Also used to send an expired request again. */
  async send(p: Principal, id: string, remember: boolean) {
    const { row, c } = await this.request(p, id);
    const expired = row.status === 'sent' && !!row.expiresAt && row.expiresAt < new Date();
    if (row.status !== 'draft' && !expired) throw new ConflictException('This request has already been sent.');
    const doc = await this.documents.findOne({ where: { tenantId: row.tenantId, clientId: row.clientId, docKey: row.docKey } });
    if (!doc || doc.sha256 !== row.sha256) throw new ConflictException('The file was replaced after this request was made. Ask again for the new file.');
    if (remember && !(await this.issuers.findOne({ where: { tenantId: row.tenantId, email: row.issuerEmail } }))) {
      await this.issuers.create({ tenantId: row.tenantId, kind: row.issuerKind, name: row.issuerName, email: row.issuerEmail, createdBy: p.id });
    }
    await this.deliver(row, c);
    return this.report(p, c.id);
  }

  async cancel(p: Principal, id: string) {
    const { row, c } = await this.request(p, id);
    if (row.status !== 'draft' && row.status !== 'sent') throw new ConflictException('This request has already been answered.');
    await row.update({ status: 'cancelled', tokenHash: null });
    return this.report(p, c.id);
  }

  // ---------- the issuer's side: no account, only the one-time link ----------

  private async byToken(token: string): Promise<{ row: VerificationRequest; doc: ClientDocument }> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new NotFoundException('This link is not valid.');
    const row = await this.requests.findOne({ where: { tokenHash: hashToken(token) } });
    if (!row) throw new NotFoundException('This link is not valid.');
    if (row.status !== 'sent') throw new GoneException('This request has already been answered. Thank you.');
    if (!row.expiresAt || row.expiresAt < new Date()) throw new GoneException('This link has expired. Please ask The Global Pass to send a new one.');
    const doc = await this.documents.findOne({ where: { tenantId: row.tenantId, clientId: row.clientId, docKey: row.docKey } });
    if (!doc || doc.sha256 !== row.sha256) throw new GoneException('The document was replaced. This request is no longer needed.');
    return { row, doc };
  }

  /** What the issuer sees before answering. Only what is needed to find the record. */
  async lookup(token: string) {
    const { row, doc } = await this.byToken(token);
    const [tenant, client] = await Promise.all([this.tenants.findByPk(row.tenantId), this.users.findOne({ where: { id: row.clientId, tenantId: row.tenantId } })]);
    return {
      agency: tenant?.name ?? '', clientName: client?.name ?? '', document: docName(row.docKey), issuerName: row.issuerName,
      issuerKind: ISSUER_KINDS[row.issuerKind as IssuerKind] ?? 'Issuer', reference: row.reference, fileName: doc.fileName, mime: doc.mime, expiresAt: row.expiresAt,
    };
  }

  async file(token: string) {
    const { doc } = await this.byToken(token);
    return { row: doc, stream: this.storage.get(doc.storageKey) };
  }

  /** Records the issuer's answer. A denial rejects the document. A confirmation verifies it once no other request for it is open. */
  async answer(token: string, dto: IssuerAnswerDto, ip: string) {
    const { row, doc } = await this.byToken(token);
    const status = dto.answer === 'confirm' ? 'confirmed' : 'denied';
    // The status in the WHERE clause makes the link single-use even if it is opened twice at once.
    const [changed] = await this.requests.update(
      { status, respondedAt: new Date(), responderName: dto.name, responderTitle: dto.title, responderNote: dto.note || null, responderIp: ip.slice(0, 45), tokenHash: null },
      { where: { id: row.id, status: 'sent' } },
    );
    if (changed !== 1) throw new GoneException('This request has already been answered. Thank you.');
    const who = `${dto.name}, ${dto.title}, ${row.issuerName} <${row.issuerEmail}>`;
    const others = await this.requests.findAll({ where: { tenantId: row.tenantId, clientId: row.clientId, docKey: row.docKey, sha256: row.sha256, id: { [Op.ne]: row.id }, status: { [Op.in]: ['draft', 'sent', 'denied'] } } });
    if (status === 'denied') {
      await this.setCheck(doc, { result: 'rejected', method: 'issuer_email', reference: `Denied by ${who}`, note: `${row.issuerName} did not confirm this document.${dto.note ? ` ${dto.note}` : ''}`.slice(0, 500), checkedBy: null, checkedByName: row.issuerName });
    } else if (!others.length) {
      await this.setCheck(doc, { result: 'verified', method: 'issuer_email', reference: `Confirmed by ${who}`.slice(0, 255), note: dto.note || null, checkedBy: null, checkedByName: row.issuerName });
    }
    await this.events.create({ tenantId: row.tenantId, caseId: row.caseId, eventKey: 'verify', text: `${row.issuerName} ${status === 'confirmed' ? 'confirmed' : 'did not confirm'} ${docName(row.docKey)}`.slice(0, 500), actorKind: 'issuer', actorId: null });
    void this.notify.issuerAnswered(row.caseId, row.tenantId, row.docKey, row.issuerName, status === 'confirmed', dto.note || null);
    return { recorded: true };
  }
}
