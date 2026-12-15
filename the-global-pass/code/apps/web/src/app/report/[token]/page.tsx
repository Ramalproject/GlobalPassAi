import type { Metadata } from 'next';
import { Logo } from '@/components/icons';
import { formatDate, formatDateTime, formatSize } from '@/components/ui';
import { API_BASE } from '@/lib/session';
import type { CheckStatus, SharedReport } from '@/lib/types';

export const metadata: Metadata = { title: 'Verification report', robots: { index: false, follow: false }, referrer: 'no-referrer' };

const TAG: Record<CheckStatus, [string, string]> = { none: ['Not uploaded', ''], pending: ['Not verified yet', 'warn'], verified: ['Verified', 'ok'], rejected: ['Rejected', 'bad'] };

/** What the QR code on a verification report opens: every document with its verdict and proof. No sign-in. */
export default async function SharedReportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let r: SharedReport | null = null;
  let problem = 'This code is not valid.';
  if (/^[A-Za-z0-9_-]{43}$/.test(token)) {
    try {
      const res = await fetch(`${API_BASE}/v1/report/${token}`, { cache: 'no-store' });
      if (res.ok) r = (await res.json()) as SharedReport;
      else problem = [((await res.json().catch(() => null)) as { message?: string | string[] } | null)?.message ?? problem].flat().join(' ');
    } catch {
      problem = 'The service is not reachable. Try again in a moment.';
    }
  }
  if (!r) return <main className="auth"><section className="card"><Logo /><h1 style={{ marginTop: 16 }}>Nothing to show</h1><p className="muted" role="alert">{problem}</p></section></main>;
  const s = r.summary;
  const file = (kind: 'document' | 'evidence', key: string): string => `/api/report/${token}/${kind}/${key}`;
  return (
    <main className="pubreport">
      <header>
        <Logo />
        <h1>Document verification report</h1>
        <p className="muted">{r.client} · {r.country}: {r.service} · prepared by {r.agency}</p>
        <p><span className={`tag ${s.complete ? 'ok' : 'warn'}`} style={{ maxWidth: 'none' }}>{s.complete ? `All ${s.uploaded} documents verified` : `${s.verified} of ${s.uploaded} documents verified`}</span></p>
        <p className="muted" style={{ fontSize: 13 }}>Live record, read on {formatDateTime(r.generatedAt)}. This code works until {formatDate(r.expiresAt)}. A verdict belongs to the exact file named by its SHA-256 fingerprint.</p>
      </header>
      {r.items.map((d) => (
        <article key={d.key} className={`card vitem ${d.status}`}>
          <div className="row"><h2 style={{ fontSize: 17 }}>{d.name}</h2><span className={`tag ${TAG[d.status][1]}`}>{TAG[d.status][0]}</span></div>
          <p className="muted vfile">{d.file.fileName} · {formatSize(d.file.size)} · uploaded {formatDateTime(d.file.uploadedAt)}<br />SHA-256 <code>{d.file.sha256}</code></p>
          {d.status === 'verified' || d.status === 'rejected' ? <p className="vproof"><strong>{d.status === 'verified' ? 'Verified' : 'Rejected'} by {d.by}</strong>, {formatDateTime(d.at)}. Method: {d.method}. Proof: {d.reference ?? 'none recorded'}.{d.note ? ` Note: ${d.note}` : ''}</p> : <p className="vproof">Method: {d.method}.</p>}
          {d.answers.map((a, i) => <p key={i} className="vreq"><span><strong>{a.issuer}</strong> {a.status === 'confirmed' ? 'confirmed' : 'did not confirm'} this document{a.responder ? `: ${a.responder}` : ''}{a.at ? `, ${formatDateTime(a.at)}` : ''}.</span></p>)}
          {d.auto.length ? <ul className="vauto" aria-label="Automatic checks">{d.auto.map((a) => <li key={a.id} className={a.pass ? 'ok' : 'bad'}><strong>{a.pass ? 'Passed' : 'Failed'}: {a.label}.</strong> {a.detail}</li>)}</ul> : null}
          {r.includeFiles ? (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <a className="btn ghost sm" href={file('document', d.key)} target="_blank" rel="noopener noreferrer">Open the document</a>
              {d.hasEvidence ? <a className="btn ghost sm" href={file('evidence', d.key)} target="_blank" rel="noopener noreferrer">Open the evidence</a> : null}
            </div>
          ) : d.hasEvidence ? <p className="muted" style={{ fontSize: 13 }}>Evidence is on file with {r.agency}.</p> : null}
        </article>
      ))}
      <p className="muted" style={{ fontSize: 13 }}>This report records who confirmed each document, how and when. It is prepared by {r.agency}, not by a government authority, and does not replace the checks of the authority that decides the application.</p>
    </main>
  );
}
