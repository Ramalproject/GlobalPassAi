/** Session plumbing shared by proxy.ts and the route handlers. No browser code imports this file. */

export const ACCESS_COOKIE = 'fv_at';
export const REFRESH_COOKIE = 'fv_rt';
export const API_BASE = (process.env.API_INTERNAL_URL ?? 'http://localhost:4000').replace(/\/$/, '');

const REFRESH_MAX_AGE = 60 * 60 * 24 * 30;

export interface TokenPair { accessToken: string; refreshToken: string; tokenType: 'Bearer'; expiresIn: number }

interface CookieWriter {
  set(name: string, value: string, options: Record<string, unknown>): unknown;
}

const base = { httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/' };

/**
 * Tokens live only in httpOnly cookies, so page scripts can never read them.
 * The access cookie expires 30 seconds before its token, which makes proxy.ts refresh it ahead of time.
 */
export function writeSession(cookies: CookieWriter, pair: TokenPair): void {
  cookies.set(ACCESS_COOKIE, pair.accessToken, { ...base, maxAge: Math.max(30, pair.expiresIn - 30) });
  cookies.set(REFRESH_COOKIE, pair.refreshToken, { ...base, maxAge: REFRESH_MAX_AGE });
}

export function clearSession(cookies: CookieWriter): void {
  cookies.set(ACCESS_COOKIE, '', { ...base, maxAge: 0 });
  cookies.set(REFRESH_COOKIE, '', { ...base, maxAge: 0 });
}

export async function postJson(path: string, body: unknown): Promise<Response> {
  return fetch(`${API_BASE}/v1${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
}

/** Exchanges a refresh token (or a single sign-on handoff code) for a new pair. Null when it is no longer valid. */
export async function refreshPair(refreshToken: string): Promise<TokenPair | null> {
  try {
    const res = await postJson('/auth/refresh', { refreshToken });
    return res.ok ? ((await res.json()) as TokenPair) : null;
  } catch {
    return null;
  }
}

/** Only same-site paths are accepted as a place to go after signing in. */
export const safeNext = (value: string | null | undefined): string => (value && /^\/(?!\/)[\w\-./?=&%]*$/.test(value) ? value : '/dashboard');

/** A state-changing request must come from this site. Lax cookies already block cross-site POSTs; this is the second check. */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
