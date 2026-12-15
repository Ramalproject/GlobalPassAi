import type { Metadata } from 'next';
import Link from 'next/link';
import { formatDate } from '@/components/ui';
import { api } from '@/lib/api';
import { plural } from '@/lib/case';
import { loadCases } from '@/lib/data';
import { isStaffRole, type CheckStatus, type Me, type VerifyQueueItem } from '@/lib/types';

export const metadata: Metadata = { title: 'Compliance' };

const TAG: Record<CheckStatus, [string, string]> = { none: ['Not uploaded', ''], pending: ['Being verified', 'warn'], verified: ['Verified', 'ok'], rejected: ['Rejected', 'bad'] };

/**
 * Compliance: whether each uploaded document has been checked and found genuine.
 * A student or an agent sees the state of their own documents. A lawyer sees the reports of their cases.
 * The super admin and admins also get the list of documents waiting for them.
 */
export default async function CompliancePage() {
  const me = await api<Me>('/auth/me');
  const role = me.user.role;
  const staff = isStaffRole(role);
  const mine = role === 'client';
  const [{ views }, queue] = await Promise.all([loadCases('', 50), staff ? api<VerifyQueueItem[]>('/verification/queue') : Promise.resolve([] as VerifyQueueItem[])]);
  const withFiles = views.filter((c) => c.documents.some((d) => d.file));
  const all = withFiles.flatMap((c) => c.documents.filter((d) => d.file));
  const count = (s: CheckStatus): number => all.filter((d) => d.check.status === s).length;
  const waiting = queue.reduce((n, q) => n + q.pending, 0);
  const reportTab = staff || role === 'lawyer' ? 'verify' : 'docs';
  return (
    <>
      <header>
        <h1>Compliance</h1>
        <p className="muted">{staff ? 'Every uploaded document is checked to be genuine before the application goes to the lawyer. Record the verdict and its proof on each case.'
          : role === 'lawyer' ? 'The verification report of each of your cases: which documents were checked, how, by whom, and the proof.'
          : `Each document ${mine ? 'you upload' : 'uploaded for your students'} is checked to be genuine by The Global Pass. An application goes to the lawyer once its required documents are verified.`}</p>
      </header>
      <section className="card">
        <div className="row"><h2>{all.length ? `${count('verified')} of ${plural(all.length, 'uploaded document')} verified` : 'No document uploaded yet'}</h2>
          <span className={`tag ${count('rejected') ? 'bad' : count('pending') ? 'warn' : 'ok'}`}>{count('rejected') ? `${count('rejected')} rejected` : count('pending') ? `${count('pending')} being verified` : 'All verified'}</span>
        </div>
        <p className="muted">{count('verified')} verified · {count('pending')} being verified · {count('rejected')} rejected</p>
      </section>
      {staff ? (
        <section className="card">
          <div className="row"><h2>Waiting for you</h2><span className={`tag ${waiting ? 'warn' : 'ok'}`}>{waiting ? plural(waiting, 'document') : 'Nothing waiting'}</span></div>
          {queue.length ? queue.map((q) => (
            <div className="item" key={q.caseId}>
              <div className="info"><div><h3>{q.client}</h3><p className="muted">{q.countryId} · {q.service} · {q.pending} of {q.uploaded} to verify{q.rejected ? ` · ${q.rejected} rejected` : ''} · last change {formatDate(q.updatedAt)}</p></div></div>
              <div className="actions"><Link className="btn sm" href={`/cases/${q.caseId}?tab=verify`}>Verify</Link></div>
            </div>
          )) : <p className="muted">No open application has a document waiting.</p>}
          <p style={{ marginTop: 12 }}><Link className="link" href="/verification">Trusted banks, accountants and other issuers</Link></p>
        </section>
      ) : null}
      {withFiles.map((c) => {
        const files = c.documents.filter((d) => d.file);
        const verified = files.filter((d) => d.check.status === 'verified').length;
        return (
          <section className="card" key={c.id}>
            <div className="row">
              <div><h2>{c.country.name}: {c.service.name}</h2>{mine ? null : <p className="muted">{c.client.name}</p>}</div>
              <Link className="btn ghost sm" href={`/cases/${c.id}?tab=${reportTab}`}>{reportTab === 'verify' ? 'Open the report' : 'Open documents'}</Link>
            </div>
            <p className="muted">{verified} of {files.length} verified</p>
            {files.map((d) => (
              <div className="item" key={d.key}>
                <div className="info"><div>
                  <h3>{d.name}</h3>
                  <p className="muted">{d.check.status === 'rejected' && d.check.note ? `${d.check.note} ${staff || role === 'lawyer' ? '' : 'Replace the file.'}` : d.check.status === 'verified' ? `Verified ${formatDate(d.check.at)}` : 'Waiting to be checked'}
                    {d.check.requests.filter((r) => r.status === 'sent' || r.status === 'confirmed' || r.status === 'denied').map((r) => ` · ${r.status === 'sent' ? 'confirmation requested from' : r.status === 'confirmed' ? 'confirmed by' : 'not confirmed by'} ${r.issuerName}`).join('')}</p>
                </div></div>
                <div className="actions"><span className={`tag ${TAG[d.check.status][1]}`}>{TAG[d.check.status][0]}</span></div>
              </div>
            ))}
          </section>
        );
      })}
    </>
  );
}
