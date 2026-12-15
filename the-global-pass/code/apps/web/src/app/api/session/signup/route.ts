import { NextResponse } from 'next/server';
import { postJson, sameOrigin, writeSession, type TokenPair } from '@/lib/session';

/** Registers a student, an agent or a lawyer. A student is signed in; an agent or a lawyer waits for approval. */
export async function POST(request: Request): Promise<NextResponse> {
  if (!sameOrigin(request)) return NextResponse.json({ message: 'Request not allowed.' }, { status: 403 });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const res = await postJson('/auth/signup', { tenant: b?.tenant || undefined, role: b?.role, name: b?.name, email: b?.email, password: b?.password, phone: b?.phone || undefined, company: b?.company || undefined, nationality: b?.nationality || undefined });
  const data = (await res.json().catch(() => ({}))) as Partial<TokenPair> & { pending?: boolean };
  if (!res.ok) return NextResponse.json(data, { status: res.status });
  if (data.pending || !data.accessToken) return NextResponse.json({ pending: true });
  const response = NextResponse.json({ pending: false });
  writeSession(response.cookies, data as TokenPair);
  return response;
}
