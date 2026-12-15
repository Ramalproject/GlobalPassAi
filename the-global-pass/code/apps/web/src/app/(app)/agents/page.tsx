import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Flag, Icon } from '@/components/icons';
import { RuleCard } from '@/components/ui';
import { api } from '@/lib/api';
import { plural } from '@/lib/case';
import type { Country, LawyerRow, Me } from '@/lib/types';

export const metadata: Metadata = { title: 'Agents' };

const TIER: Record<string, [string, string]> = { file: ['Can advise and file', 'ok'], limited: ['Limited role', 'warn'], none: ['Not authorised', 'bad'] };

/** Who is allowed to advise and file in each destination, and which lawyers of the agency act there. Not part of the client portal. */
export default async function AgentsPage({ searchParams }: { searchParams: Promise<{ country?: string }> }) {
  const sp = await searchParams;
  const me = await api<Me>('/auth/me');
  if (me.user.role === 'client') redirect('/dashboard'); // agency side only
  const [countries, lawyers] = await Promise.all([api<Country[]>('/catalog/countries'), api<LawyerRow[]>('/lawyers')]);
  const country = countries.find((c) => c.id === sp.country) ?? countries[0];
  if (!country) return <section className="card empty"><p className="muted">No countries are configured.</p></section>;
  const a = country.agents;
  const team = lawyers.filter((l) => l.countryId === country.id && l.active);
  const isClient = me.user.role === 'client';
  return (
    <>
      <header><h1>Agents</h1><p className="muted">Who is allowed to advise and file in each destination.</p></header>
      <div className="cols">
        <div className="wide">
          <section className="card">
            <p className="sub" style={{ padding: 0 }}>Destination</p>
            <div className="countries">
              {countries.map((c) => <Link key={c.id} className="country" style={{ color: 'inherit' }} aria-current={c.id === country.id ? 'true' : undefined} href={`/agents?country=${c.id}`}><Flag id={c.id} />{c.name}</Link>)}
            </div>
          </section>
          <div className="next"><Icon name="shield" size={18} /><span>{a.rule}</span></div>
          <h2>Who can act in {country.name}</h2>
          <div className="grid">
            {a.roles.map((r) => (
              <article className="svc" key={r.name}>
                <div className="row"><span className="tile t-a"><Icon name="badge" /></span><span className={`tag ${TIER[r.tier]?.[1] ?? ''}`}>{TIER[r.tier]?.[0] ?? r.tier}</span></div>
                <div><h3>{r.name}</h3><p className="who">{r.scope}</p></div>
                <p className="meta">Regulator: {r.regulator}<br />ID: {r.idLabel}</p>
              </article>
            ))}
          </div>
          <section className="card">
            <h2>{isClient ? 'How you appoint a representative' : 'How a client appoints you'}</h2>
            {a.appointmentForm
              ? <div className="item"><div className="info"><span className="code">{a.appointmentForm}</span><div><h3>Appointment form</h3><p className="muted">Filled inside the application, with the lawyer&apos;s details added from their profile.</p></div></div><div className="actions"><span className="tag">Pre-filled per case</span></div></div>
              : <p className="muted">{a.appointmentText}</p>}
            {a.register ? <div><a href={a.register} target="_blank" rel="noopener noreferrer">Official register or regulator page ↗</a></div> : null}
          </section>
          <h2>{isClient ? 'What a representative owes you' : 'Your duties as a representative'}</h2>
          <div className="grid">{a.duties.map((d) => <RuleCard key={d.title} rule={d} />)}</div>
          <p className="muted">General summary, not legal advice. Each regulator publishes the binding rules, and they change.</p>
        </div>
        <aside className="guide" aria-label={`Lawyers for ${country.name}`}>
          <h2>Lawyers for {country.name}</h2>
          <p className="muted">{team.length ? `${plural(team.length, 'lawyer')} registered for ${country.name}. Only they receive ${country.name} cases.` : `No lawyer is registered for ${country.name}. Its cases cannot be assigned or filed.`}</p>
          {team.map((l) => (
            <div className="bot" key={l.id}><p><strong>{l.name}</strong></p><p>{l.role}{l.licenceNumber ? ` · ${l.licenceNumber}` : ''}</p><p>{l.practiceAreas.join(', ')}</p></div>
          ))}
          {team.length && isClient ? <p className="muted">The lawyer who covers your service is filled into your {country.name} forms when you submit.</p> : null}
          {!isClient && me.user.role !== 'lawyer' ? <Link className="btn amber" href={`/lawyers?country=${country.id}`}>{team.length ? 'Manage lawyers' : 'Add a lawyer'}</Link> : null}
        </aside>
      </div>
    </>
  );
}
