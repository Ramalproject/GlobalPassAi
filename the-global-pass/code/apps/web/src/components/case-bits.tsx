import Link from 'next/link';
import type { ReactNode } from 'react';
import { clientForms, formsLeft, needs, PHASE, phases, plural, shortDate, span, statusTag, turn, whereNow, type PhaseKey } from '@/lib/case';
import type { CaseView, TimelineEvent } from '@/lib/types';
import { Flag, Icon } from './icons';
import { formatDateTime, Kpi } from './ui';

export function Fact({ label, value, ok, hint }: { label: string; value: ReactNode; ok: boolean; hint?: string }) {
  return (
    <div className="fact">
      <i className={`dot ${ok ? 'ok' : 'todo'}`} aria-hidden="true" />
      <span className="flabel">{label}</span>
      <strong>{value}</strong>
      {hint ? <span className="muted">{hint}</span> : null}
    </div>
  );
}

function Facts({ c, showLawyer }: { c: CaseView; showLawyer: boolean }) {
  const cf = clientForms(c);
  const done = cf.length - formsLeft(c).length;
  const firstMissing = c.documents.find((d) => d.key === c.progress.missing[0])?.name;
  return (
    <div className="cfoot">
      <div className="facts">
        <Fact label="Documents" value={`${c.progress.have}/${c.progress.total}`} ok={!c.progress.missing.length} hint={firstMissing ? `missing: ${firstMissing}${c.progress.missing.length > 1 ? ` +${c.progress.missing.length - 1}` : ''}` : undefined} />
        <Fact label="Forms" value={cf.length ? `${done}/${cf.length}` : 'none'} ok={done === cf.length} />
        <Fact label="Consent" value={c.consent ? `signed ${shortDate(c.consent.signedAt)}` : 'not signed'} ok={!!c.consent} />
        {showLawyer ? <Fact label="Lawyer" value={c.lawyer?.name ?? 'none yet'} ok={!!c.lawyer} hint={c.lawyer ? `${c.lawyer.role}${c.lawyerAssigned ? '' : ', assigned when complete'}` : `no lawyer registered for ${c.country.name}`} /> : null}
        {c.unreadMessages ? <Fact label="Messages" value={`${c.unreadMessages} unread`} ok={false} /> : null}
      </div>
    </div>
  );
}

const MessagesButton = ({ c }: { c: CaseView }) => (
  <Link className="btn sm ghost" href={`/cases/${c.id}?tab=msg`} aria-label={`Messages for ${c.service.name}${c.unreadMessages ? `, ${c.unreadMessages} unread` : ''}`}>
    Messages{c.unreadMessages ? <span className="count">{c.unreadMessages}</span> : null}
  </Link>
);

/** A client's case: one status, one sentence, one primary action, then the step dots and the facts. */
export function CaseRow({ c, now }: { c: CaseView; now: number }) {
  const [label, tone] = statusTag(c);
  const mine = turn(c) === 'client';
  const idx = c.steps.findIndex((s) => s.current);
  const need = needs(c);
  const w = whereNow(c, true);
  const line = c.status === 'filed' || c.status === 'in_review' ? `${w[0]}. ${w[1]}`
    : c.status === 'changes_requested' ? 'Your lawyer asked for changes. Update the application and send it again.'
    : need.length ? `You still need: ${need.join(', ')}.` : 'Everything is complete. Submit the application.';
  return (
    <article className="ccase">
      <div className="chead">
        <Flag id={c.country.id} />
        <div className="ctitle">
          <h2>{c.service.name}</h2>
          <p className="muted">{c.country.name} · started {shortDate(c.createdAt)} · {span(now - Date.parse(c.createdAt))} so far</p>
        </div>
        <div className="actions" style={{ display: 'flex', flexWrap: 'wrap' }}>
          <MessagesButton c={c} />
          <Link className="btn sm ghost" href={`/cases/${c.id}?tab=time`}>Timeline</Link>
          <Link className="btn sm" href={`/cases/${c.id}`}>Open <Icon name="arrow" size={16} /></Link>
        </div>
      </div>
      <p className="cline"><span className={`tag ${mine ? 'warn' : tone}`}>{mine ? 'Your turn' : label}</span>{line}</p>
      <div className="cstep">
        <HStep c={c} />
        {idx >= 0 ? <p className="muted">Step {idx + 1} of {c.steps.length}: {c.steps[idx]!.title}</p> : null}
      </div>
      <Facts c={c} showLawyer />
    </article>
  );
}

export const STAGE = { review: 'To review', client: 'Waiting on client', prep: 'In preparation', filed: 'Filed' } as const;
export type Stage = keyof typeof STAGE;
export const stageOf = (c: CaseView): Stage => (c.status === 'filed' ? 'filed' : c.status === 'in_review' ? 'review' : c.status === 'changes_requested' ? 'client' : 'prep');

/** The same compact pattern for the agency: what is holding the case, in the lawyer's terms. */
export function AgentCaseRow({ c }: { c: CaseView }) {
  const st = stageOf(c);
  const need = needs(c);
  const line = st === 'filed' ? `Filed with ${c.country.authority}${c.filedAt ? ` on ${shortDate(c.filedAt)}` : ''}. Waiting for the decision.`
    : st === 'review' ? `Complete and ready for review${c.submittedAt ? ` since ${shortDate(c.submittedAt)}` : ''}.`
    : st === 'client' ? 'The client is making the requested changes.' : `Client still needs: ${need.join(', ') || 'nothing'}.`;
  return (
    <article className="ccase">
      <div className="chead">
        <Flag id={c.country.id} />
        <div className="ctitle">
          <h2>{c.service.name}</h2>
          <p className="muted">
            {c.country.name} · {c.client.name}
            {c.lawyer ? ` · ${c.country.name} lawyer: ${c.lawyer.name} (${c.lawyer.role})${c.lawyerAssigned ? '' : ', not yet assigned'}` : ` · No lawyer registered for ${c.country.name}`}
            {c.externalRef ? ` · Ref ${c.externalRef}` : ''}
          </p>
        </div>
        <div className="actions" style={{ display: 'flex', flexWrap: 'wrap' }}>
          <MessagesButton c={c} />
          <Link className="btn sm" href={`/cases/${c.id}`}>Open case <Icon name="arrow" size={16} /></Link>
        </div>
      </div>
      <p className="cline"><span className={`tag ${st === 'review' ? 'warn' : st === 'filed' ? 'ok' : ''}`}>{STAGE[st]}</span>{line}</p>
      <Facts c={c} showLawyer={false} />
    </article>
  );
}

export function HStep({ c }: { c: CaseView }) {
  const idx = c.steps.findIndex((s) => s.current);
  return (
    <ol className="hstep" aria-label={`Step ${idx + 1} of ${c.steps.length}`}>
      {c.steps.map((s) => (
        <li key={s.title} className={s.done ? 'done' : s.current ? 'now' : ''} title={s.title}><b /></li>
      ))}
    </ol>
  );
}

const Legend = () => (
  <div className="glegend">
    {Object.values(PHASE).map(([name, cls]) => <span key={cls}><i className={cls} />{name}</span>)}
  </div>
);

function Segments({ list, from, all, now }: { list: ReturnType<typeof phases>; from: number; all: number; now: number }) {
  return (
    <>
      {list.map((x) => {
        const left = ((x.start - from) / all) * 100;
        const tip = `${PHASE[x.phase][0]}: ${span(x.end - x.start)} (${shortDate(x.start)} to ${x.end === now ? 'today' : shortDate(x.end)})`;
        return <span key={x.start} className={`gseg ${PHASE[x.phase][1]}${left > 55 ? ' r' : ''}`} tabIndex={0} role="img" aria-label={tip} data-tip={tip} style={{ left: `${left}%`, width: `${((x.end - x.start) / all) * 100}%` }} />;
      })}
    </>
  );
}

/** All applications on one timeline. Built from each case's log; nothing is estimated. */
export function Gantt({ cases, events, now }: { cases: CaseView[]; events: Record<string, TimelineEvent[]>; now: number }) {
  const rows = cases.map((c) => [c, phases(events[c.id] ?? [], now)] as const).filter(([, ph]) => ph.length);
  if (!rows.length) return null;
  const from = Math.min(...rows.map(([, ph]) => ph[0]!.start));
  const all = Math.max(now - from, 1);
  return (
    <section className="card">
      <div className="row"><h2>All applications on one timeline</h2><Legend /></div>
      <p className="muted">From the day each application started until today. Hover or focus a bar for the dates.</p>
      <div className="gantt">
        <div className="grow gaxis">
          <span />
          <div className="gtrack">{[0, 0.25, 0.5, 0.75, 1].map((f) => <span key={f} style={{ left: `${f * 100}%` }}>{f === 1 ? 'Today' : shortDate(from + all * f)}</span>)}</div>
          <span />
        </div>
        {rows.map(([c, ph]) => (
          <div className="grow" key={c.id}>
            <Link className="gname" href={`/cases/${c.id}?tab=time`} style={{ color: 'inherit' }}><Flag id={c.country.id} /><span>{c.service.name}</span></Link>
            <div className="gtrack"><Segments list={ph} from={from} all={all} now={now} /></div>
            <span className="gval">{span(now - ph[0]!.start)}<small>{whereNow(c, true)[0]}</small></span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Time spent in each phase, for the Timeline tab. */
export function PhaseSummary({ c, events, now, forClient }: { c: CaseView; events: TimelineEvent[]; now: number; forClient: boolean }) {
  const ph = phases(events, now);
  if (!ph.length) return null;
  const sum = (k: PhaseKey): number => ph.filter((x) => x.phase === k).reduce((n, x) => n + x.end - x.start, 0);
  const who = turn(c);
  const waiting = who === 'client' ? (forClient ? 'You' : 'The client') : who === 'lawyer' ? (c.lawyer?.name ?? 'The lawyer') : c.country.authority;
  const first = ph[0]!.start;
  return (
    <>
      <div className="stats" style={{ marginBottom: 18 }}>
        <Kpi value={span(now - first)} label={forClient ? 'Since you started' : 'Since it started'} sub={`from ${shortDate(first)}`} />
        {(Object.keys(PHASE) as PhaseKey[]).map((k) => (
          <Kpi key={k} value={sum(k) ? span(sum(k)) : '–'} label={k === 'checklist' && !forClient ? 'With the client' : PHASE[k][0]} sub={sum(k) ? plural(ph.filter((x) => x.phase === k).length, 'round') : 'not reached'} />
        ))}
        <Kpi value={waiting} label="Waiting on" sub={who === 'client' && forClient ? 'your action is next' : forClient ? 'no action needed from you' : who === 'lawyer' ? 'your review is next' : 'nothing to do now'} />
      </div>
      <div className="gantt" style={{ marginBottom: 18 }}>
        <div className="row" style={{ marginBottom: 8 }}><p className="sub" style={{ padding: 0 }}>Where the time went</p><Legend /></div>
        <div className="gtrack"><Segments list={ph} from={first} all={Math.max(now - first, 1)} now={now} /></div>
      </div>
    </>
  );
}

/** The step list of a service with the activity log beside it. */
export function TimelineSteps({ c, events }: { c: CaseView; events: TimelineEvent[] }) {
  return (
    <div className="cols">
      <div style={{ flex: '999 1 380px' }}>
        <p className="sub" style={{ padding: '0 0 8px' }}>Steps for this service</p>
        <ol className="tl">
          {c.steps.map((s) => (
            <li key={s.title} className={s.done ? 'done' : s.current ? 'now' : ''}>
              <b aria-hidden="true">{s.done ? '✓' : ''}</b>
              <div><h3>{s.title}</h3><p className="muted">{s.who}</p></div>
              <span className={`tag ${s.done ? 'ok' : s.current ? 'warn' : ''}`}>{s.done ? 'Done' : s.current ? 'Current step' : 'Upcoming'}</span>
            </li>
          ))}
        </ol>
        <p className="muted">
          {c.country.processingUrl
            ? <>Processing time is set by {c.country.authority} and changes often. <a href={c.country.processingUrl} target="_blank" rel="noopener noreferrer">Check the official processing times ↗</a></>
            : <>Processing time is set by the {c.country.authority} handling the case. There is no single official page, so your representative confirms it.</>}
        </p>
      </div>
      <div style={{ flex: '1 1 280px' }}>
        <p className="sub" style={{ padding: '0 0 8px' }}>Activity</p>
        {events.length
          ? <ul className="act">{events.map((e) => <li key={e.id}><strong>{e.text}</strong><span className="muted">{formatDateTime(e.at)}</span></li>)}</ul>
          : <p className="muted">Every action on this case is recorded here with its date and time.</p>}
      </div>
    </div>
  );
}

/** Status, where it is now, the lawyer, and the latest update, in one strip. */
export function StatusCard({ c, forClient, last }: { c: CaseView; forClient: boolean; last?: TimelineEvent }) {
  const [label, tone] = statusTag(c);
  const w = whereNow(c, forClient);
  const cell = (title: string, main: ReactNode, sub: ReactNode) => (
    <div className="scell"><p className="sub" style={{ padding: 0 }}>{title}</p><strong>{main}</strong><span className="muted">{sub}</span></div>
  );
  return (
    <section className="card sgrid" aria-label="Application status">
      {cell('Status', <span className={`tag ${tone}`}>{label}</span>, last ? `Updated ${formatDateTime(last.at)}` : 'No activity yet')}
      {cell('Where it is now', w[0], w[1])}
      {cell(forClient ? (c.lawyerAssigned ? 'Your lawyer' : 'Lawyer for this service') : 'Assigned lawyer', c.lawyer?.name ?? 'Not set',
        c.lawyer ? `${c.lawyer.role}${c.lawyer.licenceNumber ? ` · ${c.lawyer.licenceNumber}` : ''} · ${c.lawyer.email}${c.lawyerAssigned ? '' : ' · assigned when the application is submitted'}` : `No lawyer is registered for ${c.country.name} yet.`)}
      {forClient ? null : cell('Client', c.client.name, c.client.email)}
      {cell('Latest update', last?.text ?? 'Application started', <Link className="link" href={`/cases/${c.id}?tab=time`} style={{ minHeight: 0 }}>Open the timeline <Icon name="arrow" size={16} /></Link>)}
    </section>
  );
}
