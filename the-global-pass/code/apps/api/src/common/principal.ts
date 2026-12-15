import { createParamDecorator, ExecutionContext, ForbiddenException, SetMetadata } from '@nestjs/common';
import type { Role, Scope } from '@firmli/visa-core';
import type { Request } from 'express';

/** Who is calling. Every request that passes the auth guard has exactly one. */
export interface Principal {
  kind: 'user' | 'api_key' | 'oauth_client';
  tenantId: string;
  /** User id, API key id or OAuth client id. */
  id: string;
  /** Set for users only. */
  role?: Role;
  /** Set for machine callers only. */
  scopes: Scope[];
}

export type AuthedRequest = Request & { principal?: Principal; requestId?: string };

export const IS_PUBLIC = 'auth:public';
export const ACCESS = 'auth:access';

export interface AccessRule {
  /** User roles allowed. Omit to allow every signed-in user. */
  roles?: Role[];
  /** Scopes a machine caller needs. Omit and machine callers are refused. */
  scopes?: Scope[];
}

/** Route needs no authentication (login, token, health). */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Declares who may call a route. Routes without it are open to any signed-in user and closed to machines. */
export const Allow = (rule: AccessRule) => SetMetadata(ACCESS, rule);

export const Caller = createParamDecorator((_: unknown, ctx: ExecutionContext): Principal => {
  const p = ctx.switchToHttp().getRequest<AuthedRequest>().principal;
  if (!p) throw new ForbiddenException();
  return p;
});

export const isStaff = (p: Principal): boolean => p.kind !== 'user' || p.role === 'superadmin' || p.role === 'admin';
export const isAdmin = (p: Principal): boolean => p.kind === 'user' && (p.role === 'superadmin' || p.role === 'admin');
/** A student, or the agent who works on a student's application for them. */
export const isClientSide = (p: Principal): boolean => p.kind === 'user' && (p.role === 'client' || p.role === 'agent');
