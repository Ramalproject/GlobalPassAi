import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, API_BASE, sameOrigin } from '@/lib/session';

const MAX_BODY_BYTES = 16 * 1024 * 1024;
const PASS_THROUGH = ['content-type', 'content-disposition', 'content-length', 'x-request-id', 'retry-after', 'content-security-policy'];

type Context = { params: Promise<{ path: string[] }> };

/**
 * The browser's only door to the API. It adds the bearer token from the httpOnly cookie,
 * so the token is never readable by page scripts. The API still decides what the caller may do.
 */
async function forward(request: NextRequest, { params }: Context): Promise<NextResponse> {
  let path: string[];
  try {
    path = (await params).path.map((segment) => decodeURIComponent(segment));
  } catch {
    path = [];
  }
  // Fixed upstream host and a strict path shape: this handler cannot be pointed anywhere else.
  if (path[0] !== 'v1' || path.some((segment) => !/^[\w .():-]+$/.test(segment) || /^[. ]+$/.test(segment))) {
    return NextResponse.json({ statusCode: 404, error: 'Not Found', message: 'Not found' }, { status: 404 });
  }
  const write = request.method !== 'GET';
  if (write && !sameOrigin(request)) {
    return NextResponse.json({ statusCode: 403, error: 'Forbidden', message: 'Request not allowed.' }, { status: 403 });
  }
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!token) return NextResponse.json({ statusCode: 401, error: 'Unauthorized', message: 'Your session has ended. Sign in again.' }, { status: 401 });

  const headers = new Headers({ Authorization: `Bearer ${token}` });
  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('Content-Type', contentType);
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) headers.set('X-Forwarded-For', forwardedFor);

  let body: ArrayBuffer | undefined;
  if (write) {
    if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
      return NextResponse.json({ statusCode: 413, error: 'Payload Too Large', message: 'The file is too large.' }, { status: 413 });
    }
    const received = await request.arrayBuffer();
    body = received;
    if (received.byteLength > MAX_BODY_BYTES) return NextResponse.json({ statusCode: 413, error: 'Payload Too Large', message: 'The file is too large.' }, { status: 413 });
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${API_BASE}/${path.map(encodeURIComponent).join('/')}${request.nextUrl.search}`, { method: request.method, headers, body: body?.byteLength ? body : undefined, cache: 'no-store', redirect: 'manual' });
  } catch {
    return NextResponse.json({ statusCode: 502, error: 'Bad Gateway', message: 'The service is not reachable. Try again in a moment.' }, { status: 502 });
  }
  const out = new Headers({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
  for (const name of PASS_THROUGH) {
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  return new NextResponse(upstream.status === 204 ? null : upstream.body, { status: upstream.status, headers: out });
}

export { forward as GET, forward as POST, forward as PUT, forward as PATCH, forward as DELETE };
