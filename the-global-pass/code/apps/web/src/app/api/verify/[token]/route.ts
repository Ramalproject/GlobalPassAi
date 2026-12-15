import { NextResponse, type NextRequest } from 'next/server';
import { API_BASE, sameOrigin } from '@/lib/session';

/** Passes an issuer's answer to the API. No session: the token in the path is the credential, and the API checks it. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }): Promise<NextResponse> {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return NextResponse.json({ message: 'This link is not valid.' }, { status: 404 });
  if (!sameOrigin(request)) return NextResponse.json({ message: 'Request not allowed.' }, { status: 403 });
  const body = await request.text();
  if (body.length > 4000) return NextResponse.json({ message: 'The answer is too long.' }, { status: 413 });
  const headers = new Headers({ 'Content-Type': 'application/json' });
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) headers.set('X-Forwarded-For', forwardedFor);
  try {
    const upstream = await fetch(`${API_BASE}/v1/verify/${token}`, { method: 'POST', headers, body, cache: 'no-store' });
    return new NextResponse(upstream.body, { status: upstream.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ message: 'The service is not reachable. Try again in a moment.' }, { status: 502 });
  }
}
