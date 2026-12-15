import { NotifyService } from '../mail/notify.service';
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { ASSISTANT_CHIPS, ASSISTANT_GREETING, assistantReply, getCountry, getService, type AssistantFee } from '@firmli/visa-core';
import { AuditService } from '../common/audit.service';
import { isAdmin, type Principal } from '../common/principal';
import { Case, ChatMessage, Conversation, User } from '../database/models';
import { FeesService } from '../payments/fees.service';

const isClient = (p: Principal): boolean => p.kind === 'user' && p.role === 'client';

@Injectable()
export class ChatService {
  constructor(
    @InjectModel(Conversation) private readonly conversations: typeof Conversation,
    @InjectModel(ChatMessage) private readonly messages: typeof ChatMessage,
    @InjectModel(Case) private readonly cases: typeof Case,
    @InjectModel(User) private readonly users: typeof User,
    private readonly fees: FeesService,
    private readonly audit: AuditService,
    private readonly notify: NotifyService,
  ) {}

  private assertClient(p: Principal): void {
    if (!isClient(p)) throw new ForbiddenException('The assistant is for clients.');
  }
  private assertStaff(p: Principal): void {
    if (!isAdmin(p)) throw new ForbiddenException('Conversations are handled by the super admin or an admin.');
  }

  /** The client's conversation that is still going, if there is one. A client has at most one. */
  private current(p: Principal): Promise<Conversation | null> {
    return this.conversations.findOne({ where: { tenantId: p.tenantId, clientId: p.id, status: ['assistant', 'waiting', 'answered'] }, order: [['createdAt', 'DESC']] });
  }

  private async thread(c: Conversation) {
    const rows = await this.messages.findAll({ where: { tenantId: c.tenantId, conversationId: c.id }, order: [['createdAt', 'ASC']], limit: 500 });
    const ids = [...new Set(rows.map((r) => r.authorId).filter((v): v is string => !!v))];
    const names = new Map<string, string>(ids.length ? (await this.users.findAll({ where: { tenantId: c.tenantId, id: ids } })).map((u): [string, string] => [u.id, u.name]) : []);
    return rows.map((m) => ({ id: m.id, sender: m.sender, author: m.sender === 'team' && m.authorId ? (names.get(m.authorId) ?? null) : null, text: m.text, links: m.meta?.links ?? [], chips: m.meta?.chips ?? [], at: m.createdAt }));
  }

  private service(id: string | null) {
    const s = id ? getService(id) : undefined;
    return s ? { id: s.id, name: s.name, country: getCountry(s.countryId)?.name ?? s.countryId } : null;
  }

  // ---------- client ----------

  /** What the chat panel shows when it opens. Opening it marks the team's replies as read. */
  async open(p: Principal) {
    this.assertClient(p);
    const c = await this.current(p);
    if (!c) return { id: null, status: 'assistant' as const, greeting: ASSISTANT_GREETING, chips: ASSISTANT_CHIPS, messages: [] };
    if (c.clientUnread) await c.update({ clientUnread: 0 });
    return { id: c.id, status: c.status, greeting: ASSISTANT_GREETING, chips: ASSISTANT_CHIPS, messages: await this.thread(c) };
  }

  private async add(c: Conversation, sender: ChatMessage['sender'], text: string, authorId: string | null, meta: ChatMessage['meta'] = null): Promise<void> {
    await this.messages.create({ tenantId: c.tenantId, conversationId: c.id, sender, authorId, text, meta });
  }

  /** A message from the client. The assistant answers it, unless the conversation is with the team. */
  async say(p: Principal, text: string) {
    this.assertClient(p);
    const body = text.trim();
    const c = (await this.current(p)) ?? (await this.conversations.create({ tenantId: p.tenantId, clientId: p.id, lastMessageAt: new Date() }));
    await this.add(c, 'client', body, p.id);
    if (c.status === 'assistant') {
      const [me, cases, fees] = await Promise.all([
        this.users.findOne({ where: { id: p.id, tenantId: p.tenantId } }),
        this.cases.findAll({ where: { tenantId: p.tenantId, clientId: p.id }, order: [['updatedAt', 'DESC']], limit: 20 }),
        this.fees.list(p.tenantId),
      ]);
      const reply = assistantReply(body, {
        nationality: me?.nationality ?? null, serviceId: c.serviceId,
        cases: cases.map((x) => ({ id: x.id, serviceId: x.serviceId, status: x.status })),
        fees: Object.fromEntries(fees.map((f): [string, AssistantFee] => [f.serviceId, { currency: f.currency, government: f.government, processing: f.processing, total: f.total }])),
      });
      await this.add(c, 'assistant', reply.text, null, { links: reply.links, chips: reply.chips });
      await c.update({ serviceId: reply.serviceId ?? c.serviceId, status: reply.handover ? 'waiting' : 'assistant', lastMessageAt: new Date() });
    } else {
      await c.update({ status: 'waiting', lastMessageAt: new Date() }); // the team has something new to answer
    }
    return this.open(p);
  }

  /** The client asks for the team without typing it. */
  async handover(p: Principal) {
    this.assertClient(p);
    const c = (await this.current(p)) ?? (await this.conversations.create({ tenantId: p.tenantId, clientId: p.id, lastMessageAt: new Date() }));
    if (c.status === 'assistant') {
      await this.add(c, 'assistant', 'I am passing you to our team. Write your question below and add your phone number if you would like a call back. They reply here.', null);
      await c.update({ status: 'waiting', lastMessageAt: new Date() });
      void this.notify.conversationWaiting(p.tenantId, p.id);
    }
    return this.open(p);
  }

  /** Ends the conversation. The next message starts a new one with the assistant. */
  async end(p: Principal) {
    this.assertClient(p);
    const c = await this.current(p);
    if (c) await c.update({ status: 'closed', clientUnread: 0 });
    return this.open(p);
  }

  /** Replies from the team the client has not opened, or conversations waiting for the team. */
  async waiting(p: Principal): Promise<{ count: number }> {
    if (isClient(p)) return { count: (await this.conversations.sum('clientUnread', { where: { tenantId: p.tenantId, clientId: p.id } })) || 0 };
    if (isAdmin(p)) return { count: await this.conversations.count({ where: { tenantId: p.tenantId, status: 'waiting' } }) };
    return { count: 0 };
  }

  // ---------- team ----------

  async list(p: Principal, status?: Conversation['status']) {
    this.assertStaff(p);
    // Conversations the assistant handled alone are listed only when asked for: they need nothing from the team.
    const rows = await this.conversations.findAll({ where: { tenantId: p.tenantId, status: status ?? ['waiting', 'answered', 'closed'] }, include: [User], order: [['lastMessageAt', 'DESC']], limit: 200 });
    const last = await Promise.all(rows.map((c) => this.messages.findOne({ where: { tenantId: c.tenantId, conversationId: c.id, sender: 'client' }, order: [['createdAt', 'DESC']] })));
    return rows.map((c, i) => ({
      id: c.id, status: c.status, service: this.service(c.serviceId), lastMessageAt: c.lastMessageAt,
      client: { id: c.clientId, name: c.client?.name ?? '', email: c.client?.email ?? '', phone: c.client?.phone ?? null },
      preview: (last[i]?.text ?? '').slice(0, 160),
    }));
  }

  private async one(p: Principal, id: string): Promise<Conversation> {
    this.assertStaff(p);
    const c = await this.conversations.findOne({ where: { tenantId: p.tenantId, id }, include: [User] });
    if (!c) throw new NotFoundException('Conversation not found');
    return c;
  }

  async get(p: Principal, id: string) {
    const c = await this.one(p, id);
    return {
      id: c.id, status: c.status, service: this.service(c.serviceId), lastMessageAt: c.lastMessageAt,
      client: { id: c.clientId, name: c.client?.name ?? '', email: c.client?.email ?? '', phone: c.client?.phone ?? null },
      messages: await this.thread(c),
    };
  }

  async reply(p: Principal, id: string, text: string) {
    const c = await this.one(p, id);
    if (c.status === 'closed') throw new ConflictException('This conversation is closed.');
    await this.add(c, 'team', text.trim(), p.id);
    await c.update({ status: 'answered', clientUnread: c.clientUnread + 1, lastMessageAt: new Date() });
    await this.audit.record({ action: 'chat.replied', principal: p, entity: 'conversation', entityId: c.id });
    return { id: c.id };
  }

  async close(p: Principal, id: string) {
    const c = await this.one(p, id);
    if (c.status !== 'closed') await c.update({ status: 'closed' });
    return { id: c.id };
  }
}

