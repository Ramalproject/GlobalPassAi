import { NextResponse, type NextRequest } from 'next/server';
import { API_BASE } from '@/lib/session';

/** Shows the document to the issuer who was asked to confirm it. The API serves it only while the request is open. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ token: string }> }): Promise<NextResponse> {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return new NextResponse('Not found', { status: 404 });
  try {
    const upstream = await fetch(`${API_BASE}/v1/verify/${token}/file`, { cache: 'no-store' });
    if (!upstream.ok) return new NextResponse('This document is no longer available.', { status: upstream.status });
    const headers = new Headers({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Content-Disposition': 'inline; filename="document"' });
    const type = upstream.headers.get('content-type');
    if (type) headers.set('Content-Type', type);
    return new NextResponse(upstream.body, { status: 200, headers });
  } catch {
    return new NextResponse('The service is not reachable. Try again in a moment.', { status: 502 });
  }
}
