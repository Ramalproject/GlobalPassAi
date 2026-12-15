import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import type { Role, Scope } from '@firmli/visa-core';
import { jwtVerify, SignJWT } from 'jose';
import { randomUUID } from 'node:crypto';
import { hashSecret, randomToken } from '../common/crypto';
import type { Principal } from '../common/principal';
import { env } from '../config/env';
import { RefreshToken, User } from '../database/models';

const AUDIENCE = 'firmli-visa-api';

export interface TokenPair { accessToken: string; refreshToken: string; tokenType: 'Bearer'; expiresIn: number }

interface AccessClaims { tid: string; typ: 'user' | 'client'; role?: Role; scp?: Scope[] }

/** How long a just-rotated refresh token is still accepted, to absorb parallel requests from one browser. */
const REUSE_GRACE_MS = 10_000;

@Injectable()
export class TokenService {
  private readonly secret = new TextEncoder().encode(env().JWT_SECRET);

  constructor(@InjectModel(RefreshToken) private readonly refreshTokens: typeof RefreshToken) {}

  /** Short-lived signed access token. Carries the tenant, so no request can switch tenant by parameter. */
  async signAccess(subject: string, claims: AccessClaims): Promise<string> {
    return new SignJWT({ ...claims })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(subject)
      .setIssuer(env().JWT_ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setJti(randomUUID())
      .setExpirationTime(`${env().ACCESS_TOKEN_TTL_SECONDS}s`)
      .sign(this.secret);
  }

  async verifyAccess(token: string): Promise<Principal> {
    try {
      const { payload } = await jwtVerify(token, this.secret, { issuer: env().JWT_ISSUER, audience: AUDIENCE, algorithms: ['HS256'] });
      const c = payload as unknown as AccessClaims & { sub: string };
      if (!c.sub || !c.tid) throw new Error('missing claims');
      return c.typ === 'client'
        ? { kind: 'oauth_client', tenantId: c.tid, id: c.sub, scopes: c.scp ?? [] }
        : { kind: 'user', tenantId: c.tid, id: c.sub, role: c.role, scopes: [] };
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }

  /** Issues an access token and a new opaque refresh token. Only the hash of the refresh token is stored. */
  async issueForUser(user: User, opts: { familyId?: string; userAgent?: string | null; refreshTtlSeconds?: number } = {}): Promise<TokenPair> {
    const refreshToken = randomToken(48);
    const ttl = opts.refreshTtlSeconds ?? env().REFRESH_TOKEN_TTL_DAYS * 86_400;
    await this.refreshTokens.create({
      tenantId: user.tenantId,
      userId: user.id,
      tokenHash: hashSecret(refreshToken),
      familyId: opts.familyId ?? randomUUID(),
      expiresAt: new Date(Date.now() + ttl * 1000),
      userAgent: opts.userAgent?.slice(0, 255) ?? null,
    });
    return {
      accessToken: await this.signAccess(user.id, { tid: user.tenantId, typ: 'user', role: user.role }),
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: env().ACCESS_TOKEN_TTL_SECONDS,
    };
  }

  /**
   * Rotates a refresh token. Presenting a token that was already used means it leaked:
   * the whole family is revoked and the caller must sign in again.
   */
  async rotate(refreshToken: string): Promise<{ userId: string; familyId: string }> {
    const row = await this.refreshTokens.findOne({ where: { tokenHash: hashSecret(refreshToken) } });
    if (!row) throw new UnauthorizedException('Invalid refresh token');
    if (row.revokedAt) {
      // Two tabs (or two parallel requests) can present the same token within moments of each other.
      // Inside a short window, and only while the family is still alive, that is a race, not theft.
      const recent = Date.now() - row.revokedAt.getTime() < REUSE_GRACE_MS;
      if (recent && (await this.refreshTokens.count({ where: { familyId: row.familyId, revokedAt: null } })) > 0) {
        return { userId: row.userId, familyId: row.familyId };
      }
      await this.refreshTokens.update({ revokedAt: new Date() }, { where: { familyId: row.familyId, revokedAt: null } });
      throw new UnauthorizedException('Refresh token was already used. Sign in again.');
    }
    if (row.expiresAt.getTime() < Date.now()) throw new UnauthorizedException('Refresh token expired');
    // Conditional update: of two concurrent refreshes, only one can win.
    await this.refreshTokens.update({ revokedAt: new Date() }, { where: { id: row.id, revokedAt: null } });
    // Losing that race is the same benign case as above.
    return { userId: row.userId, familyId: row.familyId };
  }

  async revoke(refreshToken: string): Promise<void> {
    const row = await this.refreshTokens.findOne({ where: { tokenHash: hashSecret(refreshToken) } });
    if (row) await this.refreshTokens.update({ revokedAt: new Date() }, { where: { familyId: row.familyId, revokedAt: null } });
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await this.refreshTokens.update({ revokedAt: new Date() }, { where: { userId, revokedAt: null } });
  }
}
