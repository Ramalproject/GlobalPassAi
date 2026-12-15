import { NotifyService } from '../mail/notify.service';
import { BadRequestException, ConflictException, Injectable, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import type { Scope } from '@firmli/visa-core';
import * as argon2 from 'argon2';
import { Sequelize } from 'sequelize-typescript';
import { AuditService } from '../common/audit.service';
import { hashSecret, safeEqual } from '../common/crypto';
import { env } from '../config/env';
import { Lawyer, OAuthClient, Tenant, User } from '../database/models';
import type { LoginDto, OAuthTokenDto, RegisterTenantDto, SignupDto } from './dto';
import { TokenService, type TokenPair } from './token.service';

const MAX_FAILED = 8;
const LOCK_MINUTES = 15;
const GENERIC = 'Email or password is not correct.';
/** Hash of a throwaway value, verified when the account does not exist, so timing does not reveal which emails are registered. */
let decoy: Promise<string> | undefined;
const ARGON = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (plain: string): Promise<string> => argon2.hash(plain, ARGON);

@Injectable()
export class AuthService {
  constructor(
    private readonly sequelize: Sequelize,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    @InjectModel(Tenant) private readonly tenants: typeof Tenant,
    @InjectModel(User) private readonly users: typeof User,
    @InjectModel(Lawyer) private readonly lawyers: typeof Lawyer,
    @InjectModel(OAuthClient) private readonly oauthClients: typeof OAuthClient,
    private readonly notify: NotifyService,
  ) {}

  /** Creates the portal and its first user (the owner) in one transaction. */
  async registerTenant(dto: RegisterTenantDto, ip: string | null): Promise<TokenPair> {
    // This portal belongs to one company. The route only sets up the first installation.
    if (await this.tenants.count()) throw new ForbiddenException('This portal is already set up. Register as a student or as an agent instead.');
    const passwordHash = await hashPassword(dto.password);
    const user = await this.sequelize.transaction(async (transaction) => {
      const tenant = await this.tenants.create({ name: dto.tenantName, slug: dto.tenantSlug }, { transaction });
      return this.users.create({ tenantId: tenant.id, email: dto.email.toLowerCase(), name: dto.name, role: 'superadmin', passwordHash }, { transaction });
    });
    await this.audit.record({ action: 'tenant.registered', tenantId: user.tenantId, entity: 'tenant', entityId: user.tenantId, ip });
    return this.tokens.issueForUser(user);
  }

  /**
   * Self-registration into an existing agency.
   * A student gets a client account and is signed in. A lawyer account is created disabled:
   * it cannot sign in or see any case until the super admin or an admin enables it and adds the licence under Lawyers.
   */
  async signup(dto: SignupDto, ip: string | null): Promise<TokenPair | { pending: true }> {
    const tenant = await this.resolveTenant(dto.tenant);
    if (!tenant) throw new BadRequestException(dto.tenant ? 'This address is not known.' : 'Registration is not open yet.');
    if (dto.role === 'client' && (!dto.phone || !dto.nationality)) throw new BadRequestException('Enter your mobile number and choose your nationality.');
    if (dto.role === 'agent' && (!dto.company?.trim() || !dto.phone)) throw new BadRequestException('Enter your company name and mobile number.');
    const pending = dto.role !== 'client'; // lawyers and agents wait for approval
    const email = dto.email.toLowerCase();
    if (await this.users.findOne({ where: { tenantId: tenant.id, email } })) throw new ConflictException('An account with this email already exists. Sign in instead.');
    const user = await this.users.create({
      tenantId: tenant.id, email, name: dto.name.trim(), phone: dto.phone?.trim() || null, nationality: dto.nationality ?? null, role: dto.role, passwordHash: await hashPassword(dto.password),
      company: dto.role === 'agent' ? dto.company!.trim() : null, status: pending ? 'disabled' : 'active',
    });
    await this.audit.record({ action: 'user.self_registered', tenantId: tenant.id, entity: 'user', entityId: user.id, ip, meta: { role: dto.role } });
    void this.notify.registered(user);
    return pending ? { pending: true } : this.tokens.issueForUser(user);
  }

  /** The Global Pass with this address or, when no address is given, the only active agency of this installation. */
  private async resolveTenant(slug: string | undefined): Promise<Tenant | null> {
    if (slug) return this.tenants.findOne({ where: { slug, status: 'active' } });
    const active = await this.tenants.findAll({ where: { status: 'active' }, limit: 2 });
    return active.length === 1 ? active[0]! : null;
  }

  async login(dto: LoginDto, meta: { ip: string | null; userAgent: string | null }): Promise<TokenPair> {
    const tenant = await this.resolveTenant(dto.tenant);
    const user = tenant ? await this.users.findOne({ where: { tenantId: tenant.id, email: dto.email.toLowerCase() } }) : null;

    if (!user || !user.passwordHash || user.status !== 'active') {
      decoy ??= hashPassword('decoy-password-never-used');
      await argon2.verify(await decoy, dto.password).catch(() => false);
      await this.audit.record({ action: 'auth.login_failed', tenantId: tenant?.id ?? null, ip: meta.ip, meta: { reason: 'unknown_or_disabled' } });
      throw new UnauthorizedException(GENERIC);
    }
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) throw new UnauthorizedException('Too many attempts. Try again in a few minutes.');

    if (!(await argon2.verify(user.passwordHash, dto.password))) {
      const failed = user.failedLogins + 1;
      await user.update({ failedLogins: failed, lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null });
      await this.audit.record({ action: 'auth.login_failed', tenantId: user.tenantId, entity: 'user', entityId: user.id, ip: meta.ip });
      throw new UnauthorizedException(GENERIC);
    }
    await user.update({ failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() });
    await this.audit.record({ action: 'auth.login', tenantId: user.tenantId, entity: 'user', entityId: user.id, ip: meta.ip });
    return this.tokens.issueForUser(user, { userAgent: meta.userAgent });
  }

  async refresh(refreshToken: string, userAgent: string | null): Promise<TokenPair> {
    const { userId, familyId } = await this.tokens.rotate(refreshToken);
    const user = await this.users.findByPk(userId);
    if (!user || user.status !== 'active') throw new UnauthorizedException('Account is not active');
    return this.tokens.issueForUser(user, { familyId, userAgent });
  }

  async me(userId: string, tenantId: string) {
    const user = await this.users.findOne({ where: { id: userId, tenantId }, include: [Tenant] });
    if (!user || user.status !== 'active') throw new UnauthorizedException();
    const lawyer = user.role === 'lawyer' ? await this.lawyers.findOne({ where: { userId: user.id, tenantId } }) : null;
    return {
      user: { id: user.id, name: user.name, email: user.email, role: user.role, phone: user.phone, nationality: user.nationality, company: user.company },
      tenant: { id: user.tenantId, name: user.tenant?.name ?? '', slug: user.tenant?.slug ?? '' },
      lawyer: lawyer?.active ? { id: lawyer.id, countryId: lawyer.countryId, practiceAreas: lawyer.practiceAreas } : null,
    };
  }

  /** OAuth 2.0 client credentials grant (RFC 6749 section 4.4) for other CRMs. */
  async clientCredentials(dto: OAuthTokenDto, basic: string | undefined, ip: string | null) {
    let clientId = dto.client_id;
    let secret = dto.client_secret;
    if (basic?.startsWith('Basic ')) {
      const decoded = Buffer.from(basic.slice(6), 'base64').toString('utf8');
      const at = decoded.indexOf(':');
      if (at > 0) [clientId, secret] = [decodeURIComponent(decoded.slice(0, at)), decodeURIComponent(decoded.slice(at + 1))];
    }
    if (!clientId || !secret) throw new BadRequestException({ error: 'invalid_request', message: 'client_id and client_secret are required' });

    const client = await this.oauthClients.findOne({ where: { clientId } });
    if (!client || client.revokedAt || !safeEqual(client.secretHash, hashSecret(secret))) {
      await this.audit.record({ action: 'oauth.token_failed', tenantId: client?.tenantId ?? null, ip, meta: { clientId } });
      throw new UnauthorizedException({ error: 'invalid_client', message: 'Client authentication failed' });
    }
    const requested = dto.scope?.split(/\s+/).filter(Boolean) as Scope[] | undefined;
    const invalid = requested?.filter((s) => !client.scopes.includes(s)) ?? [];
    if (invalid.length) throw new BadRequestException({ error: 'invalid_scope', message: `Scope not granted to this client: ${invalid.join(' ')}` });
    const scopes = requested?.length ? requested : client.scopes;

    void client.update({ lastUsedAt: new Date() }).catch(() => undefined);
    return {
      access_token: await this.tokens.signAccess(client.id, { tid: client.tenantId, typ: 'client', scp: scopes }),
      token_type: 'Bearer' as const,
      expires_in: env().ACCESS_TOKEN_TTL_SECONDS,
      scope: scopes.join(' '),
    };
  }
}
