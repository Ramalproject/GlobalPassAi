import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { REFRESH_COOKIE, clearSession, postJson, sameOrigin } from '@/lib/session';

/** Ends the session on the server (the whole refresh-token family is revoked) and clears the cookies. */
export async function POST(request: Request): Promise<NextResponse> {
  if (!sameOrigin(request)) return NextResponse.json({ message: 'Request not allowed.' }, { status: 403 });
  const refreshToken = (await cookies()).get(REFRESH_COOKIE)?.value;
  if (refreshToken) await postJson('/auth/logout', { refreshToken }).catch(() => undefined);
  const response = NextResponse.json({ ok: true });
  clearSession(response.cookies);
  return response;
}
