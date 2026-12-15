import type { Metadata } from 'next';
import Link from 'next/link';
import { AgentCaseRow, CaseRow, Gantt, STAGE, stageOf, type Stage } from '@/components/case-bits';
import { Icon } from '@/components/icons';
import { Kpi } from '@/components/ui';
import { api } from '@/lib/api';
import { turn } from '@/lib/case';
import { loadCases, loadTimelines } from '@/lib/data';
import type { Country, LawyerRow, Me } from '@/lib/types';

export const metadata: Metadata = { title: 'Cases' };

export default async function CasesPage({ searchParams }: { searchParams: Promise<{ stage?: string; country?: string }> }) {
  const [sp, me] = await Promise.all([searchParams, api<Me>('/auth/me')]);
  return me.user.role === 'client' ? <ClientCases /> : <AgentCases stage={sp.stage} country={sp.country} me={me} />;
}

async function ClientCases() {
  const { views } = await loadCases('', 50);
  const events = await loadTimelines(views.map((c) => c.id));
  const now = Date.now();
  const sorted = [...views].sort((a, b) => Number(turn(b) === 'client') - Number(turn(a) === 'client'));
  return (
    <>
      <header><h1>My cases</h1><p className="muted">Every application, how long each stage took, and whose move it is.</p></header>
      <Gantt cases={views} events={events} now={now} />
      <section className={`card${views.length ? ' clist' : ''}`}>
        {views.length ? sorted.map((c) => <CaseRow key={c.id} c={c} now={now} />) : (
          <div className="empty">
            <span className="tile t-a"><Icon name="case" /></span>
            <p className="muted">Nothing started yet.</p>
            <Link className="btn" href="/services">Browse services</Link>
          </div>
        )}
      </section>
    </>
  );
}

const STAGE_SUB: Record<Stage, string> = { review: 'complete, ready for you', client: 'changes pending', prep: 'client still preparing', filed: 'with the authority' };

async function AgentCases({ stage, country, me }: { stage?: string; country?: string; me: Me }) {
  const [{ views, list }, countries, lawyers] = await Promise.all([loadCases('', 100), api<Country[]>('/catalog/countries'), me.user.role === 'agent' ? Promise.resolve([] as LawyerRow[]) : api<LawyerRow[]>('/lawyers')]);
  const stages = Object.keys(STAGE) as Stage[];
  const activeStage = stages.find((s) => s === stage);
  const activeCountry = countries.find((c) => c.id === country);
  const inCountry = views.filter((c) => !activeCountry || c.country.id === activeCountry.id);
  const count = (k: Stage): number => inCountry.filter((c) => stageOf(c) === k).length;
  const shown = inCountry.filter((c) => !activeStage || stageOf(c) === activeStage).sort((a, b) => stages.indexOf(stageOf(a)) - stages.indexOf(stageOf(b)));
  const href = (s?: string, c?: string): string => {
    const q = new URLSearchParams({ ...(s ? { stage: s } : {}), ...(c ? { country: c } : {}) }).toString();
    return q ? `/cases?${q}` : '/cases';
  };
  const team = activeCountry ? lawyers.filter((l) => l.countryId === activeCountry.id && l.active) : [];
  return (
    <>
      <header>
        <h1>Cases</h1>
        <p className="muted">
          {me.lawyer ? `Client applications for your country (${me.lawyer.countryId}), at every stage.` : 'Every client application, in every destination and at every stage.'} Open one to see its documents, forms, consent, messages and timeline.
          {list.total > views.length ? ` Showing the ${views.length} most recently updated of ${list.total}.` : ''}
        </p>
      </header>
      <div className="stats">{stages.map((k) => <Kpi key={k} value={count(k)} label={STAGE[k]} sub={STAGE_SUB[k]} />)}</div>
      <div className="seg" role="group" aria-label="Stage">
        <Link href={href(undefined, activeCountry?.id)} aria-current={activeStage ? undefined : 'true'}>All ({inCountry.length})</Link>
        {stages.map((k) => <Link key={k} href={href(k, activeCountry?.id)} aria-current={k === activeStage ? 'true' : undefined}>{STAGE[k]} ({count(k)})</Link>)}
      </div>
      <div className="seg" role="group" aria-label="Country">
        <Link href={href(activeStage)} aria-current={activeCountry ? undefined : 'true'}>All countries</Link>
        {countries.map((c) => <Link key={c.id} href={href(activeStage, c.id)} aria-current={c.id === activeCountry?.id ? 'true' : undefined}>{c.name} ({views.filter((v) => v.country.id === c.id).length})</Link>)}
      </div>
      {activeCountry ? <p className="muted">Lawyers for {activeCountry.name}: {team.map((l) => `${l.name} (${l.role}: ${l.practiceAreas.join(', ')})`).join(' · ') || 'none registered'}</p> : null}
      {shown.length
        ? <section className="card clist">{shown.map((c) => <AgentCaseRow key={c.id} c={c} />)}</section>
        : <section className="card"><p className="muted">{views.length ? 'No case at this stage.' : 'No client has started an application yet.'}</p></section>}
    </>
  );
}
