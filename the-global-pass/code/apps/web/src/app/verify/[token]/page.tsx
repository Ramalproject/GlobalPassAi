import type { Metadata } from 'next';
import { IssuerAnswer } from '@/components/issuer-answer';
import { Logo } from '@/components/icons';
import { formatDate } from '@/components/ui';
import { API_BASE } from '@/lib/session';

export const metadata: Metadata = { title: 'Confirm a document', robots: { index: false, follow: false }, referrer: 'no-referrer' };

interface Lookup { agency: string; clientName: string; document: string; issuerName: string; issuerKind: string; reference: string | null; fileName: string; mime: string; expiresAt: string }

/** The page an issuer (bank, accountant, employer, school) reaches from the emailed link. No sign-in. */
export default async function VerifyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let data: Lookup | null = null;
  let problem = 'This link is not valid.';
  if (/^[A-Za-z0-9_-]{43}$/.test(token)) {
    try {
      const res = await fetch(`${API_BASE}/v1/verify/${token}`, { cache: 'no-store' });
      if (res.ok) data = (await res.json()) as Lookup;
      else problem = [((await res.json().catch(() => null)) as { message?: string | string[] } | null)?.message ?? problem].flat().join(' ');
    } catch {
      problem = 'The service is not reachable. Try again in a moment.';
    }
  }
  return (
    <main className="auth">
      <section className="card" style={{ maxWidth: 560 }}>
        <Logo />
        {data ? (
          <>
            <h1 style={{ marginTop: 16 }}>Please confirm a document</h1>
            <p className="muted">{data.agency} is preparing a visa application for <strong>{data.clientName}</strong>, who gave us this document and agreed that we show it to you.</p>
            <dl className="kv" style={{ margin: '16px 0' }}>
              <div><dt>Document</dt><dd>{data.document}</dd></div>
              <div><dt>Issued by</dt><dd>{data.issuerName} ({data.issuerKind.toLowerCase()})</dd></div>
              {data.reference ? <div><dt>Reference</dt><dd>{data.reference}</dd></div> : null}
              <div><dt>Link valid until</dt><dd>{formatDate(data.expiresAt)}</dd></div>
            </dl>
            <a className="btn ghost" href={`/api/verify/${token}/file`} target="_blank" rel="noopener noreferrer">Open the document</a>
            <IssuerAnswer token={token} document={data.document} />
            <p className="muted" style={{ marginTop: 14, fontSize: 13 }}>Your name, position, answer and the time are recorded and shown to {data.agency} and the applicant&apos;s lawyer. If you were not expecting this request, close the page: nothing is recorded.</p>
          </>
        ) : (
          <>
            <h1 style={{ marginTop: 16 }}>Nothing to confirm</h1>
            <p className="muted" role="alert">{problem}</p>
          </>
        )}
      </section>
    </main>
  );
}
