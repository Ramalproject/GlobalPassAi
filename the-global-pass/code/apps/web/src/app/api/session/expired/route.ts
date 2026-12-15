import { NextResponse, type NextRequest } from 'next/server';
import { clearSession } from '@/lib/session';

/**
 * Where a page sends the browser when the API no longer accepts its session
 * (expired, revoked, or signed with a secret that has since been replaced).
 * The cookies are removed first, so the sign-in page cannot bounce back to the app.
 */
export function GET(request: NextRequest): NextResponse {
  const response = NextResponse.redirect(new URL('/login', request.url));
  clearSession(response.cookies);
  return response;
}
