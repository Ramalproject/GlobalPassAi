import { NextResponse } from 'next/server';
import { postJson, sameOrigin, writeSession, type TokenPair } from '@/lib/session';

/** Signs in with a password. The tokens go into httpOnly cookies and are never returned to the page. */
export async function POST(request: Request): Promise<NextResponse> {
  if (!sameOrigin(request)) return NextResponse.json({ message: 'Request not allowed.' }, { status: 403 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const res = await postJson('/auth/login', { tenant: body?.tenant || undefined, email: body?.email, password: body?.password });
  const data: unknown = await res.json().catch(() => ({}));
  if (!res.ok) return NextResponse.json(data, { status: res.status });
  const response = NextResponse.json({ ok: true });
  writeSession(response.cookies, data as TokenPair);
  return response;
}
