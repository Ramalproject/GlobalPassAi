import { BadRequestException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { createRemoteJWKSet, EncryptJWT, jwtDecrypt, jwtVerify } from 'jose';
import { createHash } from 'node:crypto';
import { AuditService } from '../common/audit.service';
import { decrypt, randomToken } from '../common/crypto';
import { env } from '../config/env';
import { SsoConnection, Tenant, User } from '../database/models';
import { TokenService } from './token.service';

interface Discovery { authorization_endpoint: string; token_endpoint: string; jwks_uri: string; issuer: string }
interface StatePayload { tid: string; nonce: string; verifier: string; redirect: string }

const HANDOFF_SECONDS = 60;

/**
 * OpenID Connect sign-in (authorization code flow with PKCE) against the identity provider the portal configured.
 * Works with any standards-compliant provider: Microsoft Entra ID, Google Workspace, Okta, Auth0, Keycloak.
 */
@Injectable()
export class SsoService {
  private readonly discoveryCache = new Map<string, { at: number; doc: Discovery }>();
  private readonly stateKey = Buffer.from(env().DATA_ENCRYPTION_KEY, 'base64');

  constructor(
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    @InjectModel(Tenant) private readonly tenants: typeof Tenant,
    @InjectModel(User) private readonly users: typeof User,
    @InjectModel(SsoConnection) private readonly connections: typeof SsoConnection,
  ) {}

  private callbackUrl(slug: string): string {
    return `${env().API_URL}/v1/auth/sso/${slug}/callback`;
  }

  private async connectionFor(slug: string) {
    const tenant = await this.tenants.findOne({ where: { slug, status: 'active' } });
    const connection = tenant ? await this.connections.findOne({ where: { tenantId: tenant.id, enabled: true } }) : null;
    if (!tenant || !connection) throw new NotFoundException('Single sign-on is not set up for this portal.');
    return { tenant, connection };
  }

  private async discover(issuer: string): Promise<Discovery> {
    const hit = this.discoveryCache.get(issuer);
    if (hit && Date.now() - hit.at < 600_000) return hit.doc;
    const res = await fetch(`${issuer.replace(/\/$/, '')}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new BadRequestException('The identity provider did not return its configuration.');
    const doc = (await res.json()) as Discovery;
    // The issuer in the document must be the one we asked for, or tokens could be minted by someone else.
    if (doc.issuer.replace(/\/$/, '') !== issuer.replace(/\/$/, '')) throw new BadRequestException('Identity provider issuer mismatch.');
    this.discoveryCache.set(issuer, { at: Date.now(), doc });
    return doc;
  }

  /** Step 1: build the provider's authorize URL. The PKCE verifier and nonce travel in an encrypted state value. */
  async start(slug: string, redirect: string | undefined): Promise<string> {
    const { tenant, connection } = await this.connectionFor(slug);
    const doc = await this.discover(connection.issuer);
    const verifier = randomToken(48);
    const nonce = randomToken(16);
    const safeRedirect = redirect && /^\/(?!\/)[\w\-./?=&%]*$/.test(redirect) ? redirect : '/dashboard'; // same-site paths only
    const state = await new EncryptJWT({ tid: tenant.id, nonce, verifier, redirect: safeRedirect } satisfies StatePayload)
      .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
      .setIssuedAt()
      .setExpirationTime('10m')
      .encrypt(this.stateKey);
    const url = new URL(doc.authorization_endpoint);
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: connection.clientId,
      redirect_uri: this.callbackUrl(slug),
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    }).toString();
    return url.toString();
  }

  /** Step 2: exchange the code, verify the ID token, find or create the user, hand a one-time code to the web app. */
  async callback(slug: string, code: string | undefined, state: string | undefined, ip: string | null): Promise<string> {
    if (!code || !state) throw new BadRequestException('Missing code or state.');
    const { tenant, connection } = await this.connectionFor(slug);
    let st: StatePayload;
    try {
      st = (await jwtDecrypt(state, this.stateKey)).payload as unknown as StatePayload;
    } catch {
      throw new UnauthorizedException('Sign-in session expired. Start again.');
    }
    if (st.tid !== tenant.id) throw new UnauthorizedException('Sign-in session does not match this portal.');

    const doc = await this.discover(connection.issuer);
    const tokenRes = await fetch(doc.token_endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: this.callbackUrl(slug),
        client_id: connection.clientId,
        client_secret: decrypt(connection.clientSecretEnc),
        code_verifier: st.verifier,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!tokenRes.ok) throw new UnauthorizedException('The identity provider rejected the sign-in.');
    const { id_token: idToken } = (await tokenRes.json()) as { id_token?: string };
    if (!idToken) throw new UnauthorizedException('The identity provider returned no ID token.');

    const { payload } = await jwtVerify(idToken, createRemoteJWKSet(new URL(doc.jwks_uri)), { issuer: doc.issuer, audience: connection.clientId }).catch(() => {
      throw new UnauthorizedException('The ID token could not be verified.');
    });
    if (payload.nonce !== st.nonce) throw new UnauthorizedException('Sign-in response does not match the request.');
    const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : '';
    if (!email || payload.email_verified === false) throw new ForbiddenException('Your identity provider did not confirm your email address.');
    const domain = email.split('@')[1] ?? '';
    if (connection.allowedDomains.length && !connection.allowedDomains.includes(domain)) throw new ForbiddenException('This email domain is not allowed for this portal.');

    let user = await this.users.findOne({ where: { tenantId: tenant.id, email } });
    if (user && user.ssoSubject && user.ssoSubject !== payload.sub) throw new ForbiddenException('This account is linked to a different identity.');
    if (!user) {
      // Just-in-time provisioning with our default role. Owners are never created this way.
      user = await this.users.create({ tenantId: tenant.id, email, name: typeof payload.name === 'string' ? payload.name.slice(0, 160) : email, role: connection.defaultRole, ssoSubject: payload.sub ?? null });
    } else if (!user.ssoSubject) {
      await user.update({ ssoSubject: payload.sub ?? null });
    }
    if (user.status !== 'active') throw new ForbiddenException('This account is disabled.');
    await user.update({ lastLoginAt: new Date() });
    await this.audit.record({ action: 'auth.sso_login', tenantId: tenant.id, entity: 'user', entityId: user.id, ip });

    // The web app trades this single-use, 60-second code for a normal session at POST /v1/auth/refresh.
    const handoff = await this.tokens.issueForUser(user, { refreshTtlSeconds: HANDOFF_SECONDS });
    const target = new URL('/api/session/sso', env().WEB_URL);
    target.search = new URLSearchParams({ code: handoff.refreshToken, next: st.redirect }).toString();
    return target.toString();
  }
}
