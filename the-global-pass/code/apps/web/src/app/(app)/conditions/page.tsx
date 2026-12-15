import type { Metadata } from 'next';
import Link from 'next/link';
import { Guide } from '@/components/guide';
import { Flag, Icon } from '@/components/icons';
import type { IconName } from '@/lib/art';
import { RuleCard } from '@/components/ui';
import { api } from '@/lib/api';
import type { ComplianceGroup, Country } from '@/lib/types';

export const metadata: Metadata = { title: 'Visa conditions' };

const GROUP_ICON: Record<string, IconName> = { student: 'cap', worker: 'case', visitor: 'plane', family: 'users', resident: 'home' };

/** The conditions a visa holder has to keep after approval, by country. Reference only: document checks are under Compliance. */
export default async function ConditionsPage({ searchParams }: { searchParams: Promise<{ country?: string; group?: string; q?: string }> }) {
  const sp = await searchParams;
  const countries = await api<Country[]>('/catalog/countries');
  const country = countries.find((c) => c.id === sp.country) ?? countries[0];
  if (!country) return <section className="card empty"><p className="muted">No countries are configured.</p></section>;
  const groups = await api<ComplianceGroup[]>(`/catalog/compliance/${country.id}`);
  const group = groups.find((g) => g.id === sp.group) ?? groups[0]!;
  const q = (sp.q ?? '').trim().slice(0, 80);
  const needle = q.toLowerCase();
  const list = q ? groups.flatMap((g) => g.rules).filter((r) => `${r.title} ${r.detail} ${r.figure}`.toLowerCase().includes(needle)) : group.rules;
  return (
    <>
      <header><h1>Visa conditions</h1><p className="muted">Choose a destination, then who the rules are for.</p></header>
      <div className="cols">
        <div className="wide">
          <section className="card">
            <p className="sub" style={{ padding: 0 }}>Destination</p>
            <div className="countries">
              {countries.map((c) => <Link key={c.id} className="country" style={{ color: 'inherit' }} aria-current={c.id === country.id ? 'true' : undefined} href={`/conditions?country=${c.id}`}><Flag id={c.id} />{c.name}</Link>)}
            </div>
          </section>
          <section className="card">
            <p className="sub" style={{ padding: 0 }}>Who it applies to in {country.name}</p>
            <div className="paths">
              {groups.map((g) => (
                <Link key={g.id} className="path" aria-current={!q && g.id === group.id ? 'true' : undefined} href={`/conditions?country=${country.id}&group=${g.id}`}>
                  <span className="tile"><Icon name={GROUP_ICON[g.id] ?? 'shield'} /></span>
                  <span><strong>{g.name}</strong><small>{g.rules.length} rule{g.rules.length === 1 ? '' : 's'}</small></span>
                </Link>
              ))}
            </div>
          </section>
          <div className="row">
            <h2>{q ? `${list.length} result${list.length === 1 ? '' : 's'} in ${country.name}` : `${group.name} · ${list.length} rule${list.length === 1 ? '' : 's'}`}</h2>
            <form action="/conditions" role="search" className="search">
              <Icon name="search" size={18} />
              <input type="hidden" name="country" value={country.id} />
              <label className="sr" htmlFor="cq">Search rules</label>
              <input id="cq" name="q" type="search" placeholder="Search rules" defaultValue={q} autoComplete="off" maxLength={80} />
            </form>
          </div>
          {list.length ? <div className="grid">{list.map((r) => <RuleCard key={r.title + r.figure} rule={r} />)}</div> : <section className="card empty"><p className="muted">No rule matches that search.</p></section>}
          <p className="muted">General rules, not legal advice. Individual visas carry their own conditions, and the figures change. A licensed reviewer confirms what applies.</p>
        </div>
        <Guide key={country.id} country={country.name} mode="rules" items={groups.flatMap((g) => g.rules.map((r) => ({ id: `${g.id}:${r.title}`, title: r.title, text: `${r.detail} ${r.figure}`, figure: r.figure })))} />
      </div>
    </>
  );
}
