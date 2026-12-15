import { NotifyService } from '../mail/notify.service';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import type { Principal } from '../common/principal';
import { CaseRequest, User } from '../database/models';
import { CasesService, type LoadedCase, type Side } from './cases.service';
import type { CreateRequestDto } from './dto';

/** Questions and consent requests between the lawyer side and the client on one case. */
@Injectable()
export class MessagesService {
  constructor(
    private readonly cases: CasesService,
    @InjectModel(CaseRequest) private readonly requests: typeof CaseRequest,
    @InjectModel(User) private readonly users: typeof User,
    private readonly notify: NotifyService,
  ) {}

  private view(r: CaseRequest, side: Side) {
    const mine = r.fromSide === side;
    return {
      id: r.id, kind: r.kind, from: r.fromSide, authorName: r.authorName, title: r.title, text: r.text, status: r.status,
      reply: r.reply, signedName: r.signedName, createdAt: r.createdAt, repliedAt: r.repliedAt,
      mine,
      /** True while the caller has not opened the part addressed to them. */
      unread: mine ? r.status !== 'open' && !r.replySeenAt : !r.requestSeenAt,
      /** Whether the other side has read the caller's part. */
      readByOtherSide: mine ? !!r.requestSeenAt : r.status === 'open' ? null : !!r.replySeenAt,
      canRespond: !mine && r.status === 'open',
    };
  }

  private async authorName(p: Principal): Promise<string> {
    if (p.kind !== 'user') return 'Agency';
    return (await this.users.findOne({ where: { id: p.id, tenantId: p.tenantId } }))?.name ?? 'User';
  }

  async list(p: Principal, caseId: string) {
    const c = await this.cases.load(p, caseId);
    const rows = await this.requests.findAll({ where: { tenantId: c.row.tenantId, caseId: c.row.id }, order: [['createdAt', 'DESC']] });
    return rows.map((r) => this.view(r, c.side));
  }

  async create(p: Principal, caseId: string, dto: CreateRequestDto) {
    const c = await this.cases.load(p, caseId);
    if (dto.kind === 'consent' && c.side !== 'lawyer') throw new ForbiddenException('Only the lawyer side can request a consent.');
    if (dto.kind === 'consent' && !dto.title?.trim()) throw new BadRequestException('A consent request needs a title.');
    const authorName = await this.authorName(p);
    const row = await this.requests.create({
      tenantId: c.row.tenantId, caseId: c.row.id, kind: dto.kind, fromSide: c.side, authorId: p.id, authorName,
      title: dto.title?.trim() || null, text: dto.text.trim(),
    });
    const text = c.side === 'lawyer' ? (dto.kind === 'consent' ? `${authorName} requested a consent: ${dto.title?.trim()}` : `${authorName} asked the client a question`) : 'The client asked a question';
    await this.cases.log(c.row, p, c.side === 'lawyer' ? 'query' : 'ask', text);
    void this.notify.message(c.row.id, c.row.tenantId, c.side, authorName);
    return this.view(row, c.side);
  }

  private async respondable(c: LoadedCase, requestId: string, kind: 'question' | 'consent'): Promise<CaseRequest> {
    const row = await this.requests.findOne({ where: { id: requestId, tenantId: c.row.tenantId, caseId: c.row.id } });
    if (!row) throw new NotFoundException('Message not found');
    if (row.kind !== kind) throw new BadRequestException(kind === 'consent' ? 'This is a question, not a consent request.' : 'This is a consent request. Give or decline it.');
    if (row.fromSide === c.side) throw new ForbiddenException('You cannot answer your own message.');
    return row;
  }

  /** Closes a request exactly once, even if two replies arrive together. */
  private async close(row: CaseRequest, patch: Partial<CaseRequest>): Promise<void> {
    const [changed] = await this.requests.update({ ...patch, repliedAt: new Date(), requestSeenAt: row.requestSeenAt ?? new Date() }, { where: { id: row.id, tenantId: row.tenantId, status: 'open' } });
    if (changed !== 1) throw new ConflictException('This message has already been answered.');
  }

  async reply(p: Principal, caseId: string, requestId: string, reply: string) {
    const c = await this.cases.load(p, caseId);
    const row = await this.respondable(c, requestId, 'question');
    await this.close(row, { status: 'answered', reply: reply.trim() });
    await this.cases.log(c.row, p, 'reply', c.side === 'client' ? 'The client answered a question' : `${await this.authorName(p)} answered the client's question`);
    void this.notify.message(c.row.id, c.row.tenantId, c.side, await this.authorName(p));
    return this.view(await row.reload(), c.side);
  }

  async decide(p: Principal, caseId: string, requestId: string, given: boolean, signedName?: string) {
    const c = await this.cases.load(p, caseId);
    if (c.side !== 'client') throw new ForbiddenException('Only the client can give or decline a consent.');
    const row = await this.respondable(c, requestId, 'consent');
    await this.close(row, given ? { status: 'given', signedName: signedName?.trim() ?? null } : { status: 'declined' });
    await this.cases.log(c.row, p, 'reply', `Consent ${given ? 'given' : 'declined'}: ${row.title ?? ''}`);
    return this.view(await row.reload(), c.side);
  }

  /** Marks everything addressed to the caller's side as read. Returns how many items changed. */
  async markRead(p: Principal, caseId: string) {
    const c = await this.cases.load(p, caseId);
    const base = { tenantId: c.row.tenantId, caseId: c.row.id };
    const now = new Date();
    const [a] = await this.requests.update({ requestSeenAt: now }, { where: { ...base, fromSide: { [Op.ne]: c.side }, requestSeenAt: null } });
    const [b] = await this.requests.update({ replySeenAt: now }, { where: { ...base, fromSide: c.side, status: { [Op.ne]: 'open' }, replySeenAt: null } });
    return { marked: a + b };
  }
}
