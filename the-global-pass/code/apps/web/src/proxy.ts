import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, REFRESH_COOKIE, clearSession, refreshPair, writeSession } from './lib/session';

const PUBLIC = ['/login', '/register', '/register/student', '/register/lawyer', '/api/session/signup', '/api/session/login', '/api/session/register', '/api/session/sso', '/api/session/logout', '/api/session/expired'];

/**
 * Runs before every page and route handler.
 * Keeps the session fresh and sends signed-out visitors to the sign-in page. Authorization itself is enforced by the API.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  // An issuer answering a verification request has no account: the one-time link is checked by the API.
  const isPublic = PUBLIC.some((p) => pathname === p) || /^\/(api\/)?verify\/[A-Za-z0-9_-]{43}(\/file)?$/.test(pathname)
    // An officer who scans the QR code of a verification report has no account either.
    || /^\/report\/[A-Za-z0-9_-]{43}$/.test(pathname) || /^\/api\/report\/[A-Za-z0-9_-]{43}\/(document|evidence)\/[a-z0-9_]{1,64}$/.test(pathname);
  const hasAccess = request.cookies.has(ACCESS_COOKIE);
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;

  if (hasAccess) {
    return pathname === '/login' || pathname === '/' ? NextResponse.redirect(new URL('/dashboard', request.url)) : NextResponse.next();
  }

  if (refresh && !pathname.startsWith('/api/session/')) {
    const pair = await refreshPair(refresh);
    if (pair) {
      // Make the new tokens visible to this same request, then store them in the browser.
      request.cookies.set(ACCESS_COOKIE, pair.accessToken);
      request.cookies.set(REFRESH_COOKIE, pair.refreshToken);
      const response = pathname === '/login' || pathname === '/' ? NextResponse.redirect(new URL('/dashboard', request.url)) : NextResponse.next({ request: { headers: request.headers } });
      writeSession(response.cookies, pair);
      return response;
    }
  }

  if (isPublic) return NextResponse.next();
  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ statusCode: 401, error: 'Unauthorized', message: 'Your session has ended. Sign in again.' }, { status: 401 });
  }
  const login = new URL('/login', request.url);
  if (pathname !== '/') login.searchParams.set('next', pathname + search);
  const response = NextResponse.redirect(login);
  if (refresh) clearSession(response.cookies);
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt|logo.png).*)'],
};
