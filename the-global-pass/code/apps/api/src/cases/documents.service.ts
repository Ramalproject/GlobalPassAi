import { BadRequestException, ConflictException, Injectable, NotFoundException, PayloadTooLargeException, UnsupportedMediaTypeException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { catalog, getService, readableFields } from '@firmli/visa-core';
import { createHash } from 'node:crypto';
import { Op } from 'sequelize';
import type { Principal } from '../common/principal';
import { env } from '../config/env';
import { Case, ClientDocument } from '../database/models';
import { CasesService, type LoadedCase } from './cases.service';
import { ReaderService } from './reader.service';
import { ChecksService } from '../verification/checks.service';
import { StorageService } from './storage.service';

/** Allowed types, each with the bytes a real file of that type starts with. The browser's stated type is not trusted. */
const TYPES: { mime: string; magic: number[][] }[] = [
  { mime: 'application/pdf', magic: [[0x25, 0x50, 0x44, 0x46]] },
  { mime: 'image/jpeg', magic: [[0xff, 0xd8, 0xff]] },
  { mime: 'image/png', magic: [[0x89, 0x50, 0x4e, 0x47]] },
  { mime: 'image/webp', magic: [[0x52, 0x49, 0x46, 0x46]] },
];

export function sniff(data: Buffer): string | null {
  const hit = TYPES.find((t) => t.magic.some((m) => m.every((b, i) => data[i] === b)));
  if (hit?.mime === 'image/webp' && data.subarray(8, 12).toString('ascii') !== 'WEBP') return null;
  return hit?.mime ?? null;
}

/** Keeps a file name safe to store and to put in a response header. */
export const cleanName = (name: string): string => name.normalize('NFKC').replace(/[^\p{L}\p{N} ._()-]/gu, '_').replace(/\.{2,}/g, '.').slice(0, 200) || 'document';

@Injectable()
export class DocumentsService {
  constructor(
    private readonly cases: CasesService,
    private readonly storage: StorageService,
    private readonly reader: ReaderService,
    private readonly checks: ChecksService,
    @InjectModel(ClientDocument) private readonly documents: typeof ClientDocument,
    @InjectModel(Case) private readonly caseRows: typeof Case,
  ) {}

  private assertKey(c: LoadedCase, docKey: string): void {
    if (![...c.service.required, ...c.service.optional].includes(docKey)) throw new NotFoundException('This document is not on the checklist of this application.');
  }

  async upload(p: Principal, caseId: string, docKey: string, file: Express.Multer.File | undefined) {
    const c = await this.cases.loadEditable(p, caseId);
    this.assertKey(c, docKey);
    if (!file?.buffer?.length) throw new BadRequestException('Attach one file in the "file" field.');
    if (file.size > env().MAX_UPLOAD_MB * 1024 * 1024) throw new PayloadTooLargeException(`Files can be at most ${env().MAX_UPLOAD_MB} MB.`);
    const mime = sniff(file.buffer);
    if (!mime) throw new UnsupportedMediaTypeException('Upload a PDF, JPEG, PNG or WebP file.');

    const where = { tenantId: c.row.tenantId, clientId: c.row.clientId, docKey };
    const previous = await this.documents.findOne({ where });
    const storageKey = await this.storage.put(c.row.tenantId, file.buffer);
    const values = { ...where, fileName: cleanName(file.originalname), mime, size: file.size, sha256: createHash('sha256').update(file.buffer).digest('hex'), storageKey, uploadedBy: p.id };
    const oldKey = previous?.storageKey;
    const readable = this.reader.mode !== 'off' && readableFields(docKey).length > 0;
    const reading = { readStatus: readable ? 'reading' as const : 'none' as const, readValues: null, readAt: null, readNote: null };
    const saved = previous ? await previous.update({ ...values, ...reading }) : await this.documents.create({ ...values, ...reading });
    if (oldKey) {
      await this.storage.remove(oldKey).catch(() => undefined);
      await this.reader.forget(c.row.tenantId, c.row.clientId, docKey); // unchecked values of the old file go with it
      await this.checks.void(c.row.tenantId, c.row.clientId, docKey); // and so do its verdict and open requests
    }
    // Reading runs after the response: the upload is not held up by it, and the checklist shows "Reading" until it is done.
    if (readable) void this.reader.read(c.row, saved, p).catch(() => undefined);

    await this.cases.log(c.row, p, 'doc', `${catalog.documents[docKey]?.name ?? docKey} ${previous ? 'replaced' : 'uploaded'}`);
    return this.cases.view(p, caseId);
  }

  /** Returns the stored file for streaming. Access is decided by access to the case. */
  async open(p: Principal, caseId: string, docKey: string) {
    const c = await this.cases.load(p, caseId);
    this.assertKey(c, docKey);
    const row = await this.documents.findOne({ where: { tenantId: c.row.tenantId, clientId: c.row.clientId, docKey } });
    if (!row) throw new NotFoundException('No file has been uploaded for this document.');
    return { row, stream: this.storage.get(row.storageKey) };
  }

  /** Reads the file again and fills the forms of this application. Waits for the result. */
  async read(p: Principal, caseId: string, docKey: string) {
    const c = await this.cases.loadEditable(p, caseId);
    this.assertKey(c, docKey);
    if (this.reader.mode === 'off') throw new BadRequestException('Reading documents is switched off on this installation.');
    const row = await this.documents.findOne({ where: { tenantId: c.row.tenantId, clientId: c.row.clientId, docKey } });
    if (!row) throw new NotFoundException('No file has been uploaded for this document.');
    if (!readableFields(docKey).length) throw new BadRequestException('No form asks for anything this document shows.');
    await this.reader.read(c.row, row, p);
    return this.cases.view(p, caseId);
  }

  /** A document cannot be removed while a submitted application of the same client depends on it. */
  async remove(p: Principal, caseId: string, docKey: string) {
    const c = await this.cases.loadEditable(p, caseId);
    this.assertKey(c, docKey);
    const locked = await this.caseRows.findAll({ where: { tenantId: c.row.tenantId, clientId: c.row.clientId, status: { [Op.in]: ['in_review', 'filed'] } } });
    if (locked.some((x) => getService(x.serviceId)?.required.includes(docKey))) throw new ConflictException('A submitted application uses this document, so it cannot be removed.');
    const row = await this.documents.findOne({ where: { tenantId: c.row.tenantId, clientId: c.row.clientId, docKey } });
    if (row) {
      await row.destroy();
      await this.storage.remove(row.storageKey).catch(() => undefined);
      await this.reader.forget(c.row.tenantId, c.row.clientId, docKey);
      await this.checks.void(c.row.tenantId, c.row.clientId, docKey);
      await this.cases.log(c.row, p, 'doc', `${catalog.documents[docKey]?.name ?? docKey} removed`);
    }
    return this.cases.view(p, caseId);
  }
}
