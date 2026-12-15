import { NextResponse, type NextRequest } from 'next/server';
import { refreshPair, safeNext, writeSession } from '@/lib/session';

/**
 * Last step of single sign-on. The API redirects here with a single-use code that is valid for 60 seconds.
 * The code is exchanged server-side, so the real tokens never appear in a URL.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const code = request.nextUrl.searchParams.get('code');
  const pair = code && code.length <= 200 ? await refreshPair(code) : null;
  if (!pair) return NextResponse.redirect(new URL('/login?error=sso', request.url));
  const response = NextResponse.redirect(new URL(safeNext(request.nextUrl.searchParams.get('next')), request.url));
  writeSession(response.cookies, pair);
  return response;
}
