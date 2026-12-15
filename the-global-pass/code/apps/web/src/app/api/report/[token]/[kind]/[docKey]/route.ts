import { NextResponse, type NextRequest } from 'next/server';
import { API_BASE } from '@/lib/session';

/** Opens a document or its evidence for someone who scanned the QR code of a verification report. The API decides whether the code allows it. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ token: string; kind: string; docKey: string }> }): Promise<NextResponse> {
  const { token, kind, docKey } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token) || (kind !== 'document' && kind !== 'evidence') || !/^[a-z0-9_]{1,64}$/.test(docKey)) return new NextResponse('Not found', { status: 404 });
  try {
    const upstream = await fetch(`${API_BASE}/v1/report/${token}/${kind}/${docKey}`, { cache: 'no-store' });
    if (!upstream.ok) return new NextResponse('This file is not available.', { status: upstream.status });
    const headers = new Headers({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Referrer-Policy': 'no-referrer' });
    for (const name of ['content-type', 'content-disposition']) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new NextResponse(upstream.body, { status: 200, headers });
  } catch {
    return new NextResponse('The service is not reachable. Try again in a moment.', { status: 502 });
  }
}
