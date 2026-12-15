import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectModel } from '@nestjs/sequelize';
import { hashSecret, safeEqual } from '../common/crypto';
import { ACCESS, type AccessRule, type AuthedRequest, IS_PUBLIC, type Principal } from '../common/principal';
import { ApiKey } from '../database/models';
import { TokenService } from './token.service';

export const API_KEY_PREFIX = 'fvk';
/** fvk_<12 hex chars that identify the key>_<secret>. The secret is base64url, so it may itself contain underscores. */
const API_KEY_PATTERN = /^fvk_([a-f0-9]{12})_([A-Za-z0-9_-]{32,128})$/;

/**
 * Global guard. Authenticates by bearer token (user session or OAuth2 client) or by API key,
 * then applies the route's access rule. Deny by default: a route with no rule accepts users only.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    @InjectModel(ApiKey) private readonly apiKeys: typeof ApiKey,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const principal = await this.authenticate(req);
    req.principal = principal;

    const rule = this.reflector.getAllAndOverride<AccessRule | undefined>(ACCESS, targets);
    if (principal.kind === 'user') {
      if (rule?.roles && !(principal.role && rule.roles.includes(principal.role))) throw new ForbiddenException('Your role cannot do this.');
      return true;
    }
    if (!rule?.scopes) throw new ForbiddenException('This endpoint is not available to API keys or OAuth clients.');
    const missing = rule.scopes.filter((s) => !principal.scopes.includes(s));
    if (missing.length) throw new ForbiddenException(`Missing scope: ${missing.join(', ')}`);
    return true;
  }

  private async authenticate(req: AuthedRequest): Promise<Principal> {
    const header = req.headers.authorization;
    if (header?.startsWith('Bearer ')) return this.tokens.verifyAccess(header.slice(7).trim());
    const key = req.headers['x-api-key'];
    if (typeof key === 'string' && key) return this.fromApiKey(key);
    throw new UnauthorizedException('Send a bearer token or an X-API-Key header.');
  }

  /** Key format: fvk_<prefix>_<secret>. The prefix finds the row; the secret is compared by keyed hash. */
  private async fromApiKey(raw: string): Promise<Principal> {
    const match = API_KEY_PATTERN.exec(raw);
    if (!match) throw new UnauthorizedException('Invalid API key');
    const row = await this.apiKeys.findOne({ where: { prefix: match[1] } });
    const ok = !!row && safeEqual(row.keyHash, hashSecret(raw));
    if (!row || !ok || row.revokedAt || (row.expiresAt && row.expiresAt.getTime() < Date.now())) throw new UnauthorizedException('Invalid API key');
    // Best effort, at most once a minute per key, so a busy integration does not write on every call.
    if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000) void row.update({ lastUsedAt: new Date() }).catch(() => undefined);
    return { kind: 'api_key', tenantId: row.tenantId, id: row.id, scopes: row.scopes };
  }
}
