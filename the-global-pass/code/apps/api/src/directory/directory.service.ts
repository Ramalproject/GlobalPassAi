import { NotifyService } from '../mail/notify.service';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { catalog } from '@firmli/visa-core';
import { hashPassword } from '../auth/auth.service';
import { API_KEY_PREFIX } from '../auth/auth.guard';
import { TokenService } from '../auth/token.service';
import { AuditService } from '../common/audit.service';
import { encrypt, hashSecret, randomToken } from '../common/crypto';
import type { Principal } from '../common/principal';
import { Case, ApiKey, Lawyer, OAuthClient, SsoConnection, Tenant, User } from '../database/models';
import type { CreateApiKeyDto, CreateOAuthClientDto, AddStudentDto, CreateUserDto, UpdateUserDto, UpsertLawyerDto, UpsertSsoDto } from './dto';
import { randomBytes } from 'node:crypto';
import { Op } from 'sequelize';

/** People, lawyers, single sign-on and machine credentials of one agency. Every query is scoped to the caller's tenant. */
@Injectable()
export class DirectoryService {
  constructor(
    private readonly audit: AuditService,
    private readonly tokens: TokenService,
    @InjectModel(Tenant) private readonly tenants: typeof Tenant,
    @InjectModel(User) private readonly users: typeof User,
    @InjectModel(Lawyer) private readonly lawyers: typeof Lawyer,
    @InjectModel(Case) private readonly cases: typeof Case,
    @InjectModel(SsoConnection) private readonly sso: typeof SsoConnection,
    @InjectModel(ApiKey) private readonly apiKeys: typeof ApiKey,
    @InjectModel(OAuthClient) private readonly oauthClients: typeof OAuthClient,
    private readonly notify: NotifyService,
  ) {}

  private userView = (u: User) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, nationality: u.nationality, company: u.company, agentId: u.agentId, role: u.role, status: u.status, sso: !!u.ssoSubject, lastLoginAt: u.lastLoginAt, createdAt: u.createdAt });

  // ---------- users ----------

  async listUsers(p: Principal, role?: string) {
    const rows = await this.users.findAll({ where: { tenantId: p.tenantId, ...(role ? { role } : {}) }, order: [['name', 'ASC']], limit: 1000 });
    return rows.map(this.userView);
  }

  // ---------- an agent's own students ----------

  async listStudents(p: Principal) {
    const rows = await this.users.findAll({ where: { tenantId: p.tenantId, role: 'client', agentId: p.id }, order: [['name', 'ASC']], limit: 1000 });
    return rows.map(this.userView);
  }

  /** An agent adds a student. The student signs in with the password the agent sets, to sign the consent themselves. */
  async addStudent(p: Principal, dto: AddStudentDto) {
    const email = dto.email.toLowerCase();
    if (await this.users.findOne({ where: { tenantId: p.tenantId, email } })) throw new ConflictException('An account with this email already exists. Ask our team to link this student to you.');
    const user = await this.users.create({ tenantId: p.tenantId, email, name: dto.name.trim(), phone: dto.phone.trim(), nationality: dto.nationality, role: 'client', agentId: p.id, passwordHash: await hashPassword(dto.password) });
    await this.audit.record({ action: 'user.created', principal: p, entity: 'user', entityId: user.id, meta: { role: 'client', byAgent: true } });
    void this.notify.studentAdded(user, p.id);
    return this.userView(user);
  }

  async createUser(p: Principal, dto: CreateUserDto) {
    // Integrations may only create clients; they can never mint staff accounts.
    if (p.kind !== 'user' && dto.role !== 'client') throw new ForbiddenException('API keys and OAuth clients can only create clients.');
    const email = dto.email.toLowerCase();
    if (await this.users.findOne({ where: { tenantId: p.tenantId, email } })) throw new ConflictException('A user with this email already exists.');
    const user = await this.users.create({ tenantId: p.tenantId, email, name: dto.name.trim(), role: dto.role, company: dto.role === 'agent' ? (dto.company?.trim() || null) : null, passwordHash: dto.password ? await hashPassword(dto.password) : null });
    await this.audit.record({ action: 'user.created', principal: p, entity: 'user', entityId: user.id, meta: { role: dto.role } });
    return this.userView(user);
  }

  async updateUser(p: Principal, id: string, dto: UpdateUserDto) {
    const user = await this.users.findOne({ where: { id, tenantId: p.tenantId } });
    if (!user) throw new NotFoundException('User not found');
    if (user.role === 'superadmin' && dto.status === 'disabled') throw new BadRequestException('The super admin cannot be disabled.');
    const approved = user.role === 'agent' && user.status === 'disabled' && dto.status === 'active' && !user.lastLoginAt; // first activation of a self-registered agent
    await user.update({ ...(dto.name ? { name: dto.name.trim() } : {}), ...(dto.status ? { status: dto.status } : {}) });
    if (approved) void this.notify.agentApproved(user);
    if (dto.status === 'disabled') await this.tokens.revokeAllForUser(user.id); // ends every open session at once
    await this.audit.record({ action: 'user.updated', principal: p, entity: 'user', entityId: user.id, meta: { ...dto } });
    return this.userView(user);
  }

  // ---------- lawyers ----------

  private lawyerView(l: Lawyer) {
    const role = catalog.agents[l.countryId]?.roles[l.roleIndex];
    return { id: l.id, userId: l.userId, name: l.user?.name ?? '', email: l.user?.email ?? '', countryId: l.countryId, roleIndex: l.roleIndex, role: role?.short ?? '', idLabel: role?.idLabel ?? '', phone: l.user?.phone ?? null, status: l.user?.status ?? 'active', lastLoginAt: l.user?.lastLoginAt ?? null, licenceNumber: l.licenceNumber, practiceAreas: l.practiceAreas, active: l.active };
  }

  async listLawyers(p: Principal, countryId?: string) {
    // A lawyer sees their own profile only. Staff see every lawyer.
    const own = p.kind === 'user' && p.role === 'lawyer' ? { userId: p.id } : {};
    const rows = await this.lawyers.findAll({ where: { tenantId: p.tenantId, ...own, ...(countryId ? { countryId } : {}) }, include: [User], order: [['countryId', 'ASC'], ['createdAt', 'ASC']] });
    const assigned = rows.length ? await this.cases.findAll({ where: { tenantId: p.tenantId, lawyerId: { [Op.in]: rows.map((l) => l.id) } }, attributes: ['lawyerId', 'status'] }) : [];
    return rows.map((l) => {
      const mine = assigned.filter((c) => c.lawyerId === l.id);
      return { ...this.lawyerView(l), cases: { inReview: mine.filter((c) => c.status === 'in_review').length, changesRequested: mine.filter((c) => c.status === 'changes_requested').length, filed: mine.filter((c) => c.status === 'filed').length } };
    });
  }

  /** Every agent with their company, contact details, students and how those students' applications stand. For staff. */
  async listAgents(p: Principal) {
    const agents = await this.users.findAll({ where: { tenantId: p.tenantId, role: 'agent' }, order: [['createdAt', 'DESC']], limit: 1000 });
    if (!agents.length) return [];
    const students = await this.users.findAll({ where: { tenantId: p.tenantId, role: 'client', agentId: { [Op.in]: agents.map((a) => a.id) } }, order: [['name', 'ASC']] });
    const cases = students.length ? await this.cases.findAll({ where: { tenantId: p.tenantId, clientId: { [Op.in]: students.map((s) => s.id) } }, attributes: ['clientId', 'status'] }) : [];
    return agents.map((a) => {
      const own = students.filter((s) => s.agentId === a.id);
      const ids = new Set(own.map((s) => s.id));
      const theirs = cases.filter((c) => ids.has(c.clientId));
      const count = (status: string): number => theirs.filter((c) => c.status === status).length;
      return {
        ...this.userView(a), approved: a.status === 'active' || !!a.lastLoginAt,
        students: own.map((s) => ({ id: s.id, name: s.name, email: s.email, phone: s.phone, nationality: s.nationality, cases: cases.filter((c) => c.clientId === s.id).length })),
        cases: { total: theirs.length, draft: count('draft') + count('changes_requested'), inReview: count('in_review'), filed: count('filed') },
      };
    });
  }

  /** One lawyer profile per user, for exactly one country. The role must be one that may file there. */
  async upsertLawyer(p: Principal, dto: UpsertLawyerDto) {
    const user = await this.users.findOne({ where: { id: dto.userId, tenantId: p.tenantId, role: 'lawyer' } });
    if (!user) throw new BadRequestException('userId must be a user of this portal with the role "lawyer".');
    const role = catalog.agents[dto.countryId]?.roles[dto.roleIndex];
    if (!role || role.tier !== 'file') throw new BadRequestException('This role is not allowed to file applications in that country.');
    const number = dto.licenceNumber?.trim() || null;
    if (role.idLabel !== 'None' && !number) throw new BadRequestException(`${role.idLabel} is required for ${role.short}.`);
    const values = { tenantId: p.tenantId, userId: user.id, countryId: dto.countryId, roleIndex: dto.roleIndex, licenceNumber: number, practiceAreas: dto.practiceAreas, active: dto.active ?? true };
    const existing = await this.lawyers.findOne({ where: { tenantId: p.tenantId, userId: user.id } });
    const row = existing ? await existing.update(values) : await this.lawyers.create(values);
    await this.audit.record({ action: existing ? 'lawyer.updated' : 'lawyer.created', principal: p, entity: 'lawyer', entityId: row.id, meta: { countryId: dto.countryId } });
    if (!existing && row.active) void this.notify.lawyerApproved(user, dto.countryId);
    row.user = user;
    return this.lawyerView(row);
  }

  async removeLawyer(p: Principal, id: string): Promise<void> {
    const row = await this.lawyers.findOne({ where: { id, tenantId: p.tenantId } });
    if (!row) throw new NotFoundException('Lawyer not found');
    // Deactivated, not deleted: cases already assigned keep their lawyer on record.
    await row.update({ active: false });
    await this.audit.record({ action: 'lawyer.deactivated', principal: p, entity: 'lawyer', entityId: id });
  }

  // ---------- tenant and single sign-on ----------

  async tenant(p: Principal) {
    const t = await this.tenants.findByPk(p.tenantId);
    if (!t) throw new NotFoundException();
    const s = await this.sso.findOne({ where: { tenantId: p.tenantId } });
    return { id: t.id, name: t.name, slug: t.slug, sso: s ? { issuer: s.issuer, clientId: s.clientId, allowedDomains: s.allowedDomains, defaultRole: s.defaultRole, enabled: s.enabled } : null };
  }

  /** The client secret is encrypted at rest and never returned. */
  async upsertSso(p: Principal, dto: UpsertSsoDto) {
    const values = { tenantId: p.tenantId, issuer: dto.issuer.replace(/\/$/, ''), clientId: dto.clientId, clientSecretEnc: encrypt(dto.clientSecret), allowedDomains: dto.allowedDomains.map((d) => d.toLowerCase()), defaultRole: dto.defaultRole, enabled: dto.enabled ?? true };
    const existing = await this.sso.findOne({ where: { tenantId: p.tenantId } });
    if (existing) await existing.update(values);
    else await this.sso.create(values);
    await this.audit.record({ action: 'sso.configured', principal: p, entity: 'sso_connection', meta: { issuer: values.issuer } });
    return this.tenant(p);
  }

  async removeSso(p: Principal): Promise<void> {
    await this.sso.destroy({ where: { tenantId: p.tenantId } });
    await this.audit.record({ action: 'sso.removed', principal: p, entity: 'sso_connection' });
  }

  // ---------- API keys and OAuth clients ----------

  private keyView = (k: ApiKey) => ({ id: k.id, name: k.name, prefix: `${API_KEY_PREFIX}_${k.prefix}`, scopes: k.scopes, expiresAt: k.expiresAt, revokedAt: k.revokedAt, lastUsedAt: k.lastUsedAt, createdAt: k.createdAt });

  async listApiKeys(p: Principal) {
    return (await this.apiKeys.findAll({ where: { tenantId: p.tenantId }, order: [['createdAt', 'DESC']] })).map(this.keyView);
  }

  /** The full key is returned once, here. Only its keyed hash is stored. */
  async createApiKey(p: Principal, dto: CreateApiKeyDto) {
    const prefix = randomBytes(6).toString('hex');
    const key = `${API_KEY_PREFIX}_${prefix}_${randomToken(32)}`;
    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
    if (expiresAt && expiresAt.getTime() <= Date.now()) throw new BadRequestException('expiresAt must be in the future.');
    const row = await this.apiKeys.create({ tenantId: p.tenantId, name: dto.name.trim(), prefix, keyHash: hashSecret(key), scopes: dto.scopes, createdBy: p.id, expiresAt });
    await this.audit.record({ action: 'api_key.created', principal: p, entity: 'api_key', entityId: row.id, meta: { scopes: dto.scopes } });
    return { ...this.keyView(row), key };
  }

  async revokeApiKey(p: Principal, id: string): Promise<void> {
    const [n] = await this.apiKeys.update({ revokedAt: new Date() }, { where: { id, tenantId: p.tenantId, revokedAt: null } });
    if (!n) throw new NotFoundException('API key not found');
    await this.audit.record({ action: 'api_key.revoked', principal: p, entity: 'api_key', entityId: id });
  }

  private clientView = (c: OAuthClient) => ({ id: c.id, name: c.name, clientId: c.clientId, scopes: c.scopes, revokedAt: c.revokedAt, lastUsedAt: c.lastUsedAt, createdAt: c.createdAt });

  async listOAuthClients(p: Principal) {
    return (await this.oauthClients.findAll({ where: { tenantId: p.tenantId }, order: [['createdAt', 'DESC']] })).map(this.clientView);
  }

  /** The client secret is returned once, here. */
  async createOAuthClient(p: Principal, dto: CreateOAuthClientDto) {
    const clientSecret = randomToken(40);
    const row = await this.oauthClients.create({ tenantId: p.tenantId, name: dto.name.trim(), clientId: `fvc_${randomBytes(12).toString('hex')}`, secretHash: hashSecret(clientSecret), scopes: dto.scopes, createdBy: p.id });
    await this.audit.record({ action: 'oauth_client.created', principal: p, entity: 'oauth_client', entityId: row.id, meta: { scopes: dto.scopes } });
    return { ...this.clientView(row), clientSecret };
  }

  async revokeOAuthClient(p: Principal, id: string): Promise<void> {
    const [n] = await this.oauthClients.update({ revokedAt: new Date() }, { where: { id, tenantId: p.tenantId, revokedAt: null } });
    if (!n) throw new NotFoundException('OAuth client not found');
    await this.audit.record({ action: 'oauth_client.revoked', principal: p, entity: 'oauth_client', entityId: id });
  }
}
