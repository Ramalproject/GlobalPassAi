import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { ACCESS_COOKIE, API_BASE } from './session';

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/**
 * Server-side call to the API as the signed-in user. Used by server components only.
 * Nothing is cached: every tenant and every user sees only their own data.
 */
export async function api<T>(path: string): Promise<T> {
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!token) redirect('/login');
  const res = await fetch(`${API_BASE}/v1${path}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  // Not straight to /login: the stale cookie would make the sign-in page send the browser back here, forever.
  if (res.status === 401) redirect('/api/session/expired');
  if (res.status === 404) notFound();
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string | string[] } | null;
    throw new ApiError(res.status, [body?.message ?? 'Request failed'].flat().join(' '));
  }
  return (await res.json()) as T;
}

/** Same as api(), but returns null when the caller's role is not allowed to read the resource. */
export async function apiOptional<T>(path: string): Promise<T | null> {
  try {
    return await api<T>(path);
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) return null;
    throw err;
  }
}
