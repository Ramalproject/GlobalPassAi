import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import type { FormIndexItem, Me } from '@/lib/types';

export const metadata: Metadata = { title: 'Forms' };

const BY: Record<string, string> = { client: 'Filled here by the client', employer: 'Completed by the employer', sponsor: 'Completed by the sponsor', doctor: 'Completed by the panel physician', rep: 'Prepared by the lawyer', other: 'Completed by a third party', auto: 'Covered by the document checklist' };

export default async function FormsPage() {
  const me = await api<Me>('/auth/me');
  if (me.user.role === 'client') redirect('/dashboard'); // the catalogue of forms is for the agency side; clients fill forms inside their case
  const forms = await api<FormIndexItem[]>('/catalog/forms');
  const groups = [...new Set(forms.map((f) => f.authority))];
  return (
    <>
      <header><h1>Application forms</h1><p className="muted">Every form these services file. Editions change, so the latest one is always taken from the official source.</p></header>
      {groups.map((g) => (
        <section className="card" key={g}>
          <h2>{g}</h2>
          {forms.filter((f) => f.authority === g).map((f) => (
            <div className="item" key={f.code}>
              <div className="info"><span className="code">{f.code}</span><div><h3>{f.title}</h3><p className="muted">{BY[f.filledBy] ?? f.filledBy}</p></div></div>
              <div className="actions">
                <span className="tag">{f.services} service{f.services === 1 ? '' : 's'}</span>
                {f.officialUrl ? <a href={f.officialUrl} target="_blank" rel="noopener noreferrer">Official form ↗</a> : null}
              </div>
            </div>
          ))}
        </section>
      ))}
      <p className="muted">Forms are filled inside an application: open a case, then its Application forms tab.</p>
    </>
  );
}
