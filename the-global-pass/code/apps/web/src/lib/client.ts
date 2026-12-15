/** Browser-side calls. They go to this app's own /api/proxy, which adds the token from the httpOnly cookie. */

export class RequestError extends Error {
  constructor(readonly status: number, message: string, readonly details: string[] = []) {
    super(message);
  }
}

async function fail(res: Response): Promise<never> {
  const body = (await res.json().catch(() => null)) as { message?: string | string[]; details?: Record<string, unknown> } | null;
  if (res.status === 401 && !window.location.pathname.startsWith('/login')) window.location.assign('/api/session/expired');
  const message = [body?.message ?? 'Something went wrong. Try again.'].flat();
  const extra = Object.values(body?.details ?? {}).filter(Array.isArray).flat().map(String);
  throw new RequestError(res.status, message[0] ?? '', [...message.slice(1), ...extra]);
}

export async function call<T = unknown>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  const res = await fetch(`/api/proxy/v1${path}`, {
    method,
    headers: body === undefined || isForm ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
  if (!res.ok) return fail(res);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export async function session(action: 'login' | 'logout', body: unknown = {}): Promise<void> {
  const res = await fetch(`/api/session/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) await fail(res);
}
