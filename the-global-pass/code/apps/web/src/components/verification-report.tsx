import { ActionButton } from '@/components/actions';
import { EvidenceUpload, PrintButton, ShareReport } from '@/components/verification';
import { qrPath } from '@/lib/qr';

/** The QR code of the report is hidden for now. Set to true to show it again; the API behind it is unchanged. */
const SHOW_QR: boolean = false;
import { ApiForm } from '@/components/api-form';
import { formatDate, formatDateTime, formatSize } from '@/components/ui';
import { api } from '@/lib/api';
import type { CheckStatus, VerifyReport } from '@/lib/types';

const TAG: Record<CheckStatus, [string, string]> = { none: ['Not uploaded', ''], pending: ['To verify', 'warn'], verified: ['Verified', 'ok'], rejected: ['Rejected', 'bad'] };
const REQUEST: Record<string, [string, string]> = { draft: ['Address to confirm', 'warn'], sent: ['Sent, waiting', ''], confirmed: ['Confirmed', 'ok'], denied: ['Not confirmed', 'bad'], expired: ['No answer, expired', 'warn'] };

/**
 * The verification report of an application. Staff record verdicts here; the lawyer reads it.
 * Each verdict names the exact file (SHA-256), the method, who confirmed it and when.
 */
export async function VerificationReport({ caseId }: { caseId: string }) {
  const r = await api<VerifyReport>(`/cases/${caseId}/verification`);
  const s = r.summary;
  return (
    <>
      <div className="dochead">
        <div>
          <h3>{!s.uploaded ? 'No document uploaded yet' : s.complete ? 'Every uploaded document is verified' : `${s.pending + s.rejected} of ${s.uploaded} documents not verified`}</h3>
          <p className="muted">{s.verified} verified, {s.pending} to verify, {s.rejected} rejected. A verdict belongs to one file: replacing the file asks for a new check.{r.enforced ? ' The application cannot be submitted to the lawyer before the required documents are verified.' : ''}</p>
        </div>
        {s.uploaded ? <PrintButton /> : null}
      </div>
      {SHOW_QR && s.uploaded ? (
        <section className="vshare" aria-label="QR code of this report">
          {r.share ? (() => {
            const qr = qrPath(r.share.url);
            return (
              <>
                <svg className="qr" viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="QR code that opens this verification report"><rect width={qr.size} height={qr.size} fill="#fff" /><path d={qr.d} fill="#000" /></svg>
                <div>
                  <h3>Scan to check this report</h3>
                  <p className="muted">An officer or lawyer who scans this code sees every document with its verdict and proof{r.share.includeFiles ? ', and can open the documents and the evidence' : ''}. No sign-in. Valid until {formatDate(r.share.expiresAt)}. Opened {r.share.views} {r.share.views === 1 ? 'time' : 'times'}{r.share.lastViewedAt ? `, last on ${formatDateTime(r.share.lastViewedAt)}` : ''}.</p>
                  <p className="vlink"><code>{r.share.url}</code></p>
                  {r.canVerify ? <ActionButton method="DELETE" path={`/cases/${caseId}/verification/share`} label="Switch this code off" confirm="Confirm: the code stops working" small /> : null}
                </div>
              </>
            );
          })() : (
            <div>
              <h3>QR code for officers</h3>
              <p className="muted">{r.canVerify ? 'Create a code to print on the report or the cover letter. Whoever scans it sees every document with its verdict and proof.' : 'No QR code has been created for this report yet.'}</p>
            </div>
          )}
          {r.canVerify ? <details className="vhow"><summary>{r.share ? 'Replace the code' : 'Create the code'}</summary><ShareReport caseId={caseId} replace={!!r.share} /></details> : null}
        </section>
      ) : null}
      {r.items.map((d) => (
        <article key={d.key} className={`vitem ${d.status}`}>
          <div className="row">
            <h3>{d.name}{d.required ? '' : ' (if it applies)'}</h3>
            <span className={`tag ${TAG[d.status][1]}`}>{TAG[d.status][0]}</span>
          </div>
          <p className="muted vfile">{d.file.fileName} · {formatSize(d.file.size)} · uploaded {formatDateTime(d.file.uploadedAt)}<br />SHA-256 <code>{d.file.sha256}</code></p>
          {d.status === 'verified' || d.status === 'rejected' ? (
            <p className="vproof">
              <strong>{d.status === 'verified' ? 'Verified' : 'Rejected'} by {d.by}</strong>, {formatDateTime(d.at)}. Proof: {d.reference ?? 'none recorded'}.{d.note ? ` Note: ${d.note}` : ''}{' '}
              {d.evidence ? <a href={`/api/proxy/v1/cases/${caseId}/verification/${encodeURIComponent(d.key)}/evidence`} target="_blank" rel="noopener noreferrer">Evidence: {d.evidence.fileName} ({formatSize(d.evidence.size)})</a> : null}{' '}
              {r.canVerify ? <EvidenceUpload caseId={caseId} docKey={d.key} name={d.name} has={!!d.evidence} /> : null}
            </p>
          ) : null}
          {d.auto.length ? (
            <ul className="vauto" aria-label="Automatic checks">
              {d.auto.map((a) => <li key={a.id} className={a.pass ? 'ok' : 'bad'}><strong>{a.pass ? 'Passed' : 'Failed'}: {a.label}.</strong> {a.detail}</li>)}
            </ul>
          ) : null}
          {d.requests.map((q) => (
            <div key={q.id} className="vreq">
              <span><strong>{q.issuerName}</strong> &lt;{q.issuerEmail}&gt;{q.reference ? ` · ${q.reference}` : ''}{q.responder ? ` · answered by ${q.responder}, ${formatDateTime(q.respondedAt)}` : q.sentAt ? ` · sent ${formatDateTime(q.sentAt)}` : ''}{q.responderNote ? ` · "${q.responderNote}"` : ''}</span>
              <span className={`tag ${REQUEST[q.status]?.[1] ?? ''}`}>{REQUEST[q.status]?.[0] ?? q.status}</span>
              {r.canVerify && (q.status === 'draft' || q.status === 'expired') ? (
                <>
                  <ActionButton method="POST" path={`/verification/requests/${q.id}/send`} body={{ remember: false }} label={q.status === 'draft' ? 'Address is correct: send' : 'Send again'} confirm="Confirm: send the email" small />
                  {q.status === 'draft' ? <ActionButton method="POST" path={`/verification/requests/${q.id}/send`} body={{ remember: true }} label="Send and trust this address" confirm="Confirm: send, and send automatically next time" small /> : null}
                </>
              ) : null}
              {r.canVerify && (q.status === 'draft' || q.status === 'sent') ? <ActionButton method="POST" path={`/verification/requests/${q.id}/cancel`} label="Cancel" confirm="Confirm cancel" small /> : null}
            </div>
          ))}
          <details className="vhow" open={d.status === 'pending' && r.canVerify}>
            <summary>How to verify: {d.how.title}</summary>
            <p>{d.how.how} {d.how.url ? <a href={d.how.url} target="_blank" rel="noopener noreferrer">Open the official check</a> : null}</p>
            {r.canVerify ? (
              <ApiForm key={`${d.key}-${d.status}-${d.at ?? ''}`} method="POST" path={`/cases/${caseId}/verification/${encodeURIComponent(d.key)}`} submitLabel="Record verdict" primary={false}
                fields={[
                  { name: 'result', label: 'Verdict', type: 'select', required: true, options: [{ value: 'verified', label: 'Verified: genuine' }, { value: 'rejected', label: 'Rejected: not genuine or not acceptable' }] },
                  { name: 'reference', label: 'Proof', required: true, minLength: 3, maxLength: 255, hint: 'Confirmation number, who you spoke to and how, or the online check and its date.' },
                  { name: 'note', label: 'Note (required when rejecting; the client sees it)', type: 'textarea', maxLength: 500, wide: true },
                ]} />
            ) : null}
          </details>
        </article>
      ))}
    </>
  );
}
