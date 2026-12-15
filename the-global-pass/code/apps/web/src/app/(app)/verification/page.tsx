import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ActionButton } from '@/components/actions';
import { ApiForm } from '@/components/api-form';
import { formatDate } from '@/components/ui';
import { api } from '@/lib/api';
import { isStaffRole, type IssuerRow, type Me, type VerifyQueueItem } from '@/lib/types';

export const metadata: Metadata = { title: 'Compliance desk' };

const KIND: Record<string, string> = { bank: 'Bank', ca: 'Chartered accountant', employer: 'Employer', school: 'School or university', other: 'Other issuer' };

/** Staff desk for document verification: what is waiting, and the issuers whose address the agency has confirmed. */
export default async function VerificationPage() {
  const me = await api<Me>('/auth/me');
  if (!isStaffRole(me.user.role)) redirect('/dashboard');
  const [queue, issuers] = await Promise.all([api<VerifyQueueItem[]>('/verification/queue'), api<IssuerRow[]>('/verification/issuers')]);
  const waiting = queue.reduce((n, q) => n + q.pending, 0);
  return (
    <>
      <header><h1>Compliance desk</h1><p className="muted">Every document is checked before the application goes to the lawyer. The lawyer receives the report with the proof for each one.</p></header>
      <section className="card">
        <div className="row"><h2>Waiting for you</h2><span className={`tag ${waiting ? 'warn' : 'ok'}`}>{waiting ? `${waiting} ${waiting === 1 ? 'document' : 'documents'}` : 'Nothing waiting'}</span></div>
        {queue.length ? (
          <div style={{ overflowX: 'auto' }}>
            <table className="dtable" style={{ minWidth: 560 }}>
              <thead><tr><th scope="col">Client</th><th scope="col">Service</th><th scope="col">To verify</th><th scope="col">Rejected</th><th scope="col">Last change</th><th scope="col"><span className="sr">Open</span></th></tr></thead>
              <tbody>
                {queue.map((q) => (
                  <tr key={q.caseId}>
                    <td><strong>{q.client}</strong></td><td>{q.countryId} · {q.service}</td><td>{q.pending} of {q.uploaded}</td><td>{q.rejected || '—'}</td><td>{formatDate(q.updatedAt)}</td>
                    <td><Link className="btn ghost sm" href={`/cases/${q.caseId}?tab=verify`}>Verify</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="muted">No open application has a document waiting.</p>}
      </section>
      <section className="card">
        <h2>Trusted issuers</h2>
        <p className="muted">Banks, accountants, employers and schools whose email address you have confirmed yourself, from their own website or by phone. A confirmation request to one of these addresses is emailed as soon as the client asks. Any other address waits for you.</p>
        {issuers.length ? (
          <div style={{ overflowX: 'auto' }}>
            <table className="dtable" style={{ minWidth: 560 }}>
              <thead><tr><th scope="col">Name</th><th scope="col">Type</th><th scope="col">Email</th><th scope="col"><span className="sr">Remove</span></th></tr></thead>
              <tbody>{issuers.map((i) => <tr key={i.id}><td><strong>{i.name}</strong></td><td>{KIND[i.kind] ?? i.kind}</td><td>{i.email}</td><td><ActionButton method="DELETE" path={`/verification/issuers/${i.id}`} label="Remove" confirm="Confirm remove" small /></td></tr>)}</tbody>
            </table>
          </div>
        ) : <p className="muted">No issuer yet.</p>}
        <ApiForm method="POST" path="/verification/issuers" submitLabel="Add issuer" primary={false}
          fields={[
            { name: 'kind', label: 'Type', type: 'select', required: true, options: Object.entries(KIND).map(([value, label]) => ({ value, label })) },
            { name: 'name', label: 'Name', required: true, minLength: 2, maxLength: 160 },
            { name: 'email', label: 'Official email address', type: 'email', required: true, maxLength: 254 },
          ]} />
      </section>
    </>
  );
}
