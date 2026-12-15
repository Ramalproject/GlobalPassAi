import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { canAskIssuer, type CheckStatus } from '@firmli/visa-core';
import { Op } from 'sequelize';
import { env } from '../config/env';
import { StorageService } from '../cases/storage.service';
import { ClientDocument, DocumentCheck, VerificationRequest } from '../database/models';

export interface CheckView {
  status: CheckStatus;
  /** Why it was rejected. Shown to the client so they know what to replace. */
  note: string | null;
  method: string | null; reference: string | null; by: string | null; at: Date | null;
  evidence: { fileName: string; size: number } | null;
  /** A confirmation by email can be requested from whoever issued this document. */
  canAsk: boolean;
  requests: { id: string; kind: string; issuerName: string; issuerEmail: string; reference: string | null; status: string; trusted: boolean; sentAt: Date | null; respondedAt: Date | null; responder: string | null; responderNote: string | null }[];
}

/** Reads the verification state of documents. Kept free of case logic so the case view can use it. */
@Injectable()
export class ChecksService {
  constructor(
    private readonly storage: StorageService,
    @InjectModel(DocumentCheck) private readonly checks: typeof DocumentCheck,
    @InjectModel(VerificationRequest) private readonly requests: typeof VerificationRequest,
  ) {}

  get required(): boolean { return env().DOCUMENT_VERIFICATION === 'required'; }

  /** A verdict counts only for the exact file it was given on. */
  static status(doc: ClientDocument | undefined, check: DocumentCheck | undefined): CheckStatus {
    if (!doc) return 'none';
    return check && check.sha256 === doc.sha256 ? check.result : 'pending';
  }

  /** The state of every given document of one client, by document key. */
  async forClient(tenantId: string, clientId: string, docs: ClientDocument[], countryId: string, keys: string[]): Promise<Map<string, CheckView>> {
    const [checks, requests] = await Promise.all([
      this.checks.findAll({ where: { tenantId, clientId, docKey: { [Op.in]: keys } } }),
      this.requests.findAll({ where: { tenantId, clientId, docKey: { [Op.in]: keys }, status: { [Op.ne]: 'cancelled' } }, order: [['createdAt', 'ASC']] }),
    ]);
    const docBy = new Map(docs.map((d) => [d.docKey, d]));
    const checkBy = new Map(checks.map((c) => [c.docKey, c]));
    return new Map(keys.map((key) => {
      const doc = docBy.get(key);
      const check = checkBy.get(key);
      const status = ChecksService.status(doc, check);
      const current = status === 'verified' || status === 'rejected' ? check! : null;
      return [key, {
        status, note: current?.result === 'rejected' ? current.note : null,
        method: current?.method ?? null, reference: current?.reference ?? null, by: current?.checkedByName ?? null, at: current?.updatedAt ?? null,
        evidence: current?.evidenceKey ? { fileName: current.evidenceName ?? 'evidence', size: current.evidenceSize ?? 0 } : null,
        canAsk: canAskIssuer(key, countryId),
        requests: requests.filter((r) => r.docKey === key && r.sha256 === doc?.sha256).map((r) => ({
          id: r.id, kind: r.issuerKind, issuerName: r.issuerName, issuerEmail: r.issuerEmail, reference: r.reference, status: r.status === 'sent' && r.expiresAt && r.expiresAt < new Date() ? 'expired' : r.status,
          trusted: r.trusted, sentAt: r.sentAt, respondedAt: r.respondedAt, responder: r.responderName ? `${r.responderName}, ${r.responderTitle ?? ''}`.replace(/, $/, '') : null, responderNote: r.responderNote,
        })),
      }];
    }));
  }

  /** A removed or replaced file takes its verdict and its open requests with it. */
  async void(tenantId: string, clientId: string, docKey: string): Promise<void> {
    const old = await this.checks.findOne({ where: { tenantId, clientId, docKey } });
    if (old?.evidenceKey) await this.storage.remove(old.evidenceKey).catch(() => undefined);
    await this.checks.destroy({ where: { tenantId, clientId, docKey } });
    await this.requests.update({ status: 'cancelled', tokenHash: null }, { where: { tenantId, clientId, docKey, status: { [Op.in]: ['draft', 'sent'] } } });
  }
}
