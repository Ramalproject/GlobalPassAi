import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { Flag, Icon, Ring } from '@/components/icons';
import { Kpi, formatDateTime } from '@/components/ui';
import { api } from '@/lib/api';
import { formHref, formsLeft, KEY_EVENTS, plural } from '@/lib/case';
import { loadCases, loadTimelines } from '@/lib/data';
import type { CaseView, Country, LawyerRow, Me, TimelineEvent } from '@/lib/types';

export const metadata: Metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  const me = await api<Me>('/auth/me');
  if (me.user.role === 'agent') redirect('/students'); // an agent starts from their students
  return me.user.role === 'client' ? <ClientDashboard /> : <AgentDashboard me={me} />;
}

function Hero({ title, text, action, percent, caption }: { title: string; text: string; action: ReactNode; percent: number; caption: string }) {
  return (
    <section className="hero">
      <div className="hero-main">
        <span className="tag">Next step</span>
        <h1>{title}</h1>
        <p>{text}</p>
        <div>{action}</div>
      </div>
      <div className="hero-side">
        <Ring percent={percent} />
        <span style={{ color: '#C9D2E3' }}>{caption}</span>
      </div>
    </section>
  );
}

const Cta = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link className="btn amber" href={href}>{children} <Icon name="arrow" size={18} /></Link>
);

async function ClientDashboard() {
  const [{ views }, countries] = await Promise.all([loadCases('', 50), api<Country[]>('/catalog/countries')]);
  const events = await loadTimelines(views.map((c) => c.id));
  const drafting = views.filter((c) => c.status === 'draft' || c.status === 'changes_requested');
  const review = views.filter((c) => c.status === 'in_review');
  const filed = views.filter((c) => c.status === 'filed');
  const reqTotal = drafting.reduce((n, c) => n + c.progress.total, 0);
  const reqHave = drafting.reduce((n, c) => n + c.progress.have, 0);
  const percent = reqTotal ? Math.round((reqHave / reqTotal) * 100) : views.length ? 100 : 0;

  // Missing documents, ranked by how many open cases each one moves forward. One upload covers all of them.
  const missing = new Map<string, { name: string; cases: CaseView[] }>();
  for (const c of drafting) for (const d of c.documents) if (d.required && !d.file) missing.set(d.key, { name: d.name, cases: [...(missing.get(d.key)?.cases ?? []), c] });
  const need = [...missing.entries()].sort((a, b) => b[1].cases.length - a[1].cases.length);

  const asked = views.find((c) => c.unreadMessages > 0);
  const changed = drafting.find((c) => c.status === 'changes_requested');
  const forms = drafting.find((c) => !c.progress.missing.length && formsLeft(c).length);
  const unsigned = drafting.find((c) => !c.progress.missing.length && !formsLeft(c).length && !c.consent);
  const ready = drafting.find((c) => c.ready);
  const next: [string, string, string, string] =
    asked ? [`${asked.lawyer?.name ?? 'Your lawyer'} sent you a message`, `${asked.service.name}: ${plural(asked.unreadMessages, 'unread message')}.`, 'Open messages', `/cases/${asked.id}?tab=msg`]
    : changed ? ['Your reviewer asked for changes', `${changed.service.name}: update the application and send it again.`, 'Open case', `/cases/${changed.id}`]
    : need[0] ? [`Upload your ${need[0][1].name.toLowerCase()}`, `It is required by ${plural(need[0][1].cases.length, 'open case')}. One upload covers all of them.`, 'Go to checklist', `/cases/${need[0][1].cases[0]!.id}?tab=docs`]
    : forms ? ['Fill and save your forms', `${forms.service.name}: ${plural(formsLeft(forms).length, 'form')} left.`, 'Continue forms', formHref(forms.id, formsLeft(forms)[0]!.code)]
    : unsigned ? ['Sign the consent', `${unsigned.service.name}: documents and forms are complete.`, 'Sign now', `/cases/${unsigned.id}?tab=forms`]
    : ready ? ['Ready to send', `${ready.service.name} has every document, form and the consent.`, 'Submit application', `/cases/${ready.id}`]
    : review.length ? ['Nothing to do right now', `${plural(review.length, 'case')} with the reviewer. Change requests will show here.`, 'My cases', '/cases']
    : filed.length ? ['Filed and waiting', `${plural(filed.length, 'case')} filed. The decision will show here.`, 'My cases', '/cases']
    : ['Start your first application', `${countries.reduce((n, c) => n + c.services, 0)} services across ${countries.length} destinations, each with its checklist and forms.`, 'Browse services', '/services'];

  const updates = views.flatMap((c) => (events[c.id] ?? []).filter((e) => KEY_EVENTS[e.key]).map((e) => ({ e, c }))).sort((a, b) => Date.parse(b.e.at) - Date.parse(a.e.at)).slice(0, 3);
  const docsOnFile = new Set(views.flatMap((c) => c.documents.filter((d) => d.file).map((d) => d.key))).size;
  const column = (name: string, list: CaseView[], empty: string) => (
    <div className="col">
      <p className="sub" style={{ padding: 0 }}>{name} · {list.length}</p>
      {list.length ? list.map((c) => (
        <Link key={c.id} className="kcard" href={`/cases/${c.id}`}>
          <Flag id={c.country.id} />
          <span>
            <strong>{c.service.name}</strong>
            <span className="bar"><i style={{ width: `${c.progress.percent}%` }} /></span>
            <small>{c.progress.have} of {c.progress.total} documents</small>
          </span>
        </Link>
      )) : <p className="muted">{empty}</p>}
    </div>
  );
  const top = Math.max(1, ...countries.map((c) => c.services));
  return (
    <>
      <header><h1>Dashboard</h1><p className="muted">Where every application stands and what to do next.</p></header>
      <Hero title={next[0]} text={next[1]} action={<Cta href={next[3]}>{next[2]}</Cta>} percent={percent} caption={reqTotal ? `${reqHave} of ${reqTotal} required documents on open checklists` : 'No open checklist'} />
      <div className="stats">
        <Kpi value={drafting.length + review.length} label="Active cases" sub={drafting.length + review.length ? `in ${plural(new Set([...drafting, ...review].map((c) => c.country.id)).size, 'destination')}` : 'none started'} />
        <Kpi value={review.length} label="In legal review" sub={review.length ? 'waiting on the reviewer' : 'nothing waiting'} />
        <Kpi value={filed.length} label="Filed" sub={filed.length ? 'awaiting a decision' : 'none yet'} />
        <Kpi value={docsOnFile} label="Documents on file" sub="uploaded once, reused everywhere" />
      </div>
      {updates.length ? (
        <section className="card">
          <div className="row"><h2>Latest updates</h2><Link className="link" href="/updates">All updates <Icon name="arrow" size={16} /></Link></div>
          {updates.map(({ e, c }) => <UpdateRow key={e.id} e={e} c={c} />)}
        </section>
      ) : null}
      <section className="card">
        <h2>Pipeline</h2>
        <div className="board">
          {column('Checklist', drafting, 'Start a service to see it here.')}
          {column('Legal review', review, 'Complete an application and submit it.')}
          {column('Filed', filed, 'Your lawyer files approved cases.')}
          {column('Decision', [], 'Opens after filing.')}
        </div>
      </section>
      {need.length ? (
        <section className="card">
          <h2>Documents that unlock the most</h2>
          <p className="muted">Missing documents, ranked by how many of your cases each one moves forward.</p>
          {need.slice(0, 5).map(([key, { name, cases }]) => (
            <div className="brow" key={key}>
              <span className="bname">{name}</span>
              <span className="track" aria-hidden="true"><i style={{ width: `${Math.max(4, Math.round((cases.length / need[0]![1].cases.length) * 100))}%` }} /></span>
              <span className="bval">{plural(cases.length, 'case')}</span>
              <Link className="btn ghost" href={`/cases/${cases[0]!.id}?tab=docs`}><Icon name="upload" size={18} />Upload</Link>
            </div>
          ))}
        </section>
      ) : null}
      <section>
        <h2 style={{ marginBottom: 12 }}>Destinations</h2>
        <div className="grid">
          {countries.map((c) => {
            const yours = views.filter((v) => v.country.id === c.id).length;
            return (
              <article className="svc" key={c.id}>
                <div className="row"><Flag id={c.id} />{yours ? <span className="tag ok">{plural(yours, 'case')}</span> : null}</div>
                <h3>{c.name}</h3>
                <div className="brow" style={{ border: 0, padding: 0 }}>
                  <span className="bval" style={{ textAlign: 'left' }}>{plural(c.services, 'service')}</span>
                  <span className="track" aria-hidden="true"><i style={{ width: `${Math.max(4, Math.round((c.services / top) * 100))}%` }} /></span>
                </div>
                <p className="meta">Applications go to {c.authority}</p>
                <Link className="apply" href={`/services?country=${c.id}`} aria-label={`Open services for ${c.name}`}>Open services<Icon name="arrow" size={18} /></Link>
              </article>
            );
          })}
        </div>
      </section>
    </>
  );
}

function UpdateRow({ e, c }: { e: TimelineEvent; c: CaseView }) {
  const key = KEY_EVENTS[e.key];
  return (
    <div className="item">
      <div className="info"><Flag id={c.country.id} /><div><h3>{e.text}</h3><p className="muted">{c.service.name} · {formatDateTime(e.at)}</p></div></div>
      <div className="actions">
        {key ? <span className={`tag ${key[1]}`}>{key[0]}</span> : null}
        <Link className="btn ghost" href={`/cases/${c.id}?tab=time`}>Open</Link>
      </div>
    </div>
  );
}

async function AgentDashboard({ me }: { me: Me }) {
  const [{ views, list }, countries, lawyers] = await Promise.all([loadCases('', 100), api<Country[]>('/catalog/countries'), api<LawyerRow[]>('/lawyers')]);
  const rows = countries.map((c) => {
    const mine = views.filter((v) => v.country.id === c.id);
    return { c, waiting: mine.filter((v) => v.status === 'in_review'), filed: mine.filter((v) => v.status === 'filed').length, open: mine.filter((v) => v.status === 'draft' || v.status === 'changes_requested').length, team: lawyers.filter((l) => l.countryId === c.id && l.active) };
  });
  const sum = (f: (r: (typeof rows)[number]) => number): number => rows.reduce((n, r) => n + f(r), 0);
  const covered = rows.filter((r) => r.team.length).length;
  const blocked = rows.filter((r) => r.waiting.length && !r.team.length).sort((a, b) => b.waiting.length - a.waiting.length)[0];
  const ready = rows.find((r) => r.waiting.length && r.team.length);
  const staff = me.user.role !== 'lawyer';
  const next: [string, string, string, string] =
    blocked ? [`Add a lawyer for ${blocked.c.name}`, `${plural(blocked.waiting.length, 'case')} waiting. Filing is locked without one.`, staff ? 'Add a lawyer' : 'Open desk', staff ? `/lawyers?country=${blocked.c.id}` : `/desk?country=${blocked.c.id}`]
    : ready ? [`Review ${ready.waiting[0]!.service.name}`, `${plural(ready.waiting.length, 'case')} waiting in ${ready.c.name}. Approve and file, or request changes.`, 'Open desk', `/desk?country=${ready.c.id}`]
    : ['Your desk is clear', 'A case arrives when a client submits a complete application for legal review.', 'All cases', '/cases'];
  return (
    <>
      <header><h1>Agent dashboard</h1><p className="muted">Cases waiting for a licensed representative, by destination.{list.total > views.length ? ` Showing the ${views.length} most recently updated of ${list.total} cases.` : ''}</p></header>
      <Hero title={next[0]} text={next[1]} action={<Cta href={next[3]}>{next[2]}</Cta>} percent={Math.round((covered / Math.max(countries.length, 1)) * 100)} caption={`Countries with a lawyer: ${covered} of ${countries.length}`} />
      <div className="stats">
        <Kpi value={sum((r) => r.waiting.length)} label="Waiting for review" sub="complete applications sent by clients" />
        <Kpi value={sum((r) => r.open)} label="In preparation" sub="clients still working on them" />
        <Kpi value={sum((r) => r.filed)} label="Filed" sub="approved and filed" />
        <Kpi value={`${covered}/${countries.length}`} label="Countries covered" sub={`${plural(lawyers.filter((l) => l.active).length, 'lawyer')} registered`} />
      </div>
      <section className="card">
        <h2>Your desk by destination</h2>
        <div style={{ overflowX: 'auto' }}>
          <table className="dtable">
            <thead>
              <tr><th scope="col">Destination</th><th scope="col">Who can file</th><th scope="col">Appointed with</th><th scope="col">Lawyers for this country</th><th scope="col" className="num">Waiting</th><th scope="col" className="num">Filed</th><th scope="col"><span className="sr">Open</span></th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.c.id}>
                  <th scope="row"><span className="info"><Flag id={r.c.id} />{r.c.name}</span></th>
                  <td>{r.c.agents.roles.filter((t) => t.tier === 'file').map((t) => t.short).join(', ')}</td>
                  <td>{r.c.agents.appointmentForm ? <span className="code">{r.c.agents.appointmentForm}</span> : 'No form'}</td>
                  <td>{r.team.length ? r.team.map((l) => `${l.name} (${l.role})`).join(', ') : <span className="tag warn">None</span>}</td>
                  <td className="num">{r.waiting.length}</td>
                  <td className="num">{r.filed}</td>
                  <td><Link className="btn ghost" href={`/desk?country=${r.c.id}`} aria-label={`Open desk for ${r.c.name}`}>Open desk</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="card">
        <h2>Waiting cases</h2>
        {sum((r) => r.waiting.length) ? rows.flatMap((r) => r.waiting.map((v) => (
          <div className="item" key={v.id}>
            <div className="info"><Flag id={r.c.id} /><div><h3>{v.service.name}</h3><p className="muted">{v.client.name} · {v.progress.total} required documents on file · {plural(v.forms.length, 'form')} prepared</p></div></div>
            <div className="actions">{r.team.length ? null : <span className="tag warn">No lawyer for this country</span>}<Link className="btn ghost" href={`/cases/${v.id}`}>Open case</Link></div>
          </div>
        ))) : <p className="muted">No cases waiting.</p>}
      </section>
    </>
  );
}
