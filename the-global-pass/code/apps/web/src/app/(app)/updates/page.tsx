import type { Metadata } from 'next';
import Link from 'next/link';
import { Flag } from '@/components/icons';
import { formatDateTime } from '@/components/ui';
import { KEY_EVENTS, statusTag, whereNow } from '@/lib/case';
import { loadCases, loadTimelines } from '@/lib/data';

export const metadata: Metadata = { title: 'Updates' };

export default async function UpdatesPage() {
  const { views } = await loadCases('', 50);
  const events = await loadTimelines(views.map((c) => c.id));
  const all = views.flatMap((c) => (events[c.id] ?? []).map((e) => ({ e, c }))).sort((a, b) => Date.parse(b.e.at) - Date.parse(a.e.at)).slice(0, 200);
  return (
    <>
      <header><h1>Updates</h1><p className="muted">Every change on your applications, newest first. Lawyer assignments, change requests and filings are marked.</p></header>
      {views.length ? (
        <section className="card">
          <h2>Where each application is</h2>
          {views.map((c) => {
            const w = whereNow(c, true);
            return (
              <div className="item" key={c.id}>
                <div className="info"><Flag id={c.country.id} /><div><h3>{c.service.name}</h3><p className="muted">{w[1]}{c.lawyerAssigned && c.lawyer ? ` Lawyer: ${c.lawyer.name}.` : ''}</p></div></div>
                <div className="actions"><span className={`tag ${statusTag(c)[1]}`}>{w[0]}</span><Link className="btn ghost" href={`/cases/${c.id}`}>Open</Link></div>
              </div>
            );
          })}
        </section>
      ) : null}
      <section className="card">
        <h2>Activity</h2>
        {all.length ? all.map(({ e, c }) => {
          const key = KEY_EVENTS[e.key];
          return (
            <div className="item" key={e.id}>
              <div className="info"><Flag id={c.country.id} /><div><h3>{e.text}</h3><p className="muted">{c.service.name} · {formatDateTime(e.at)}</p></div></div>
              <div className="actions">{key ? <span className={`tag ${key[1]}`}>{key[0]}</span> : null}<Link className="btn ghost" href={`/cases/${c.id}?tab=time`}>Open</Link></div>
            </div>
          );
        }) : <p className="muted">Nothing yet. Updates appear here as soon as you start an application.</p>}
      </section>
    </>
  );
}
