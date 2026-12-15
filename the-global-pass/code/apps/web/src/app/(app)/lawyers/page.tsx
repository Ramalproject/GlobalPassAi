import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ActionButton } from '@/components/actions';
import { ApiForm } from '@/components/api-form';
import { Flag } from '@/components/icons';
import { formatDate } from '@/components/ui';
import { api, apiOptional } from '@/lib/api';
import { plural } from '@/lib/case';
import { isStaffRole, type Country, type LawyerRow, type Me, type UserRow } from '@/lib/types';

export const metadata: Metadata = { title: 'Lawyers' };

const AREAS = [['study', 'Study'], ['work', 'Work'], ['live', 'Immigration'], ['visit', 'Visit'], ['family', 'Family'], ['other', 'Requests and appeals']] as const;
const areaNames = (ids: string[]): string => ids.map((a) => AREAS.find(([k]) => k === a)?.[1] ?? a).join(', ');

/** The lawyers who act for the agency in each country. A lawyer only receives cases for their own country. */
export default async function LawyersPage({ searchParams }: { searchParams: Promise<{ country?: string }> }) {
  const sp = await searchParams;
  const [me, countries, lawyers] = await Promise.all([api<Me>('/auth/me'), api<Country[]>('/catalog/countries'), api<LawyerRow[]>('/lawyers')]);
  if (me.user.role === 'lawyer') redirect('/profile'); // a lawyer sees only their own details
  if (!isStaffRole(me.user.role)) redirect('/dashboard');
  const staff = true;
  const selected = countries.find((c) => c.id === sp.country) ?? countries[0];
  const users = staff ? ((await apiOptional<UserRow[]>('/users?role=lawyer')) ?? []).filter((u) => u.status === 'active') : [];
  const filing = selected?.agents.roles.filter((r) => r.tier === 'file') ?? [];
  return (
    <>
      <header><h1>Lawyers</h1><p className="muted">The lawyers who act for {me.tenant.name} in each country. A lawyer only receives cases for their own country.</p></header>
      <section className="card">
        <h2>Lawyers by country</h2>
        <p className="muted">A submitted application is assigned to the lawyer of its country who covers its practice area. If nobody covers that area, it goes to another lawyer of the same country, never to another country.</p>
        {countries.map((c) => {
          const team = lawyers.filter((l) => l.countryId === c.id && l.active);
          return (
            <div className="fgroup" key={c.id} id={c.id}>
              <div className="row">
                <div className="info" style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Flag id={c.id} /><h3>{c.name}</h3></div>
                <span className={`tag ${team.length ? 'ok' : 'warn'}`}>{team.length ? `${plural(team.length, 'lawyer')} · ${c.services} services covered` : 'No lawyer yet'}</span>
              </div>
              {team.length ? team.map((l) => (
                <div className="item" key={l.id}>
                  <div className="info"><div><h3>{l.name} · {l.role}</h3><p className="muted">{l.licenceNumber ? `${l.idLabel}: ${l.licenceNumber} · ` : ''}{l.email}{l.phone ? ` · ${l.phone}` : ''}</p><p className="muted">Practice areas: {areaNames(l.practiceAreas)}</p><p className="muted">{l.cases.inReview} in review · {l.cases.changesRequested} sent back · {l.cases.filed} filed · last sign-in {formatDate(l.lastLoginAt)}{l.status === 'disabled' ? ' · account disabled' : ''}</p></div></div>
                  {staff ? <div className="actions"><ActionButton method="DELETE" path={`/lawyers/${l.id}`} label="Remove" confirm="Confirm remove" /></div> : null}
                </div>
              )) : <p className="muted" style={{ marginTop: 8 }}>Cases for {c.name} cannot be assigned or filed until a lawyer is added.</p>}
            </div>
          );
        })}
        <p className="muted" style={{ marginTop: 10 }}>Numbers are stored, not verified against the public register.</p>
      </section>
      {staff && selected ? (
        <section className="card">
          <div className="row"><h2>Add or update a lawyer</h2></div>
          <div className="seg" role="group" aria-label="Country">
            {countries.map((c) => <Link key={c.id} href={`/lawyers?country=${c.id}`} aria-current={c.id === selected.id ? 'true' : undefined}>{c.name}</Link>)}
          </div>
          {users.length === 0 ? (
            <p className="muted">First add a person with the role Lawyer under <Link href="/people">People</Link>.</p>
          ) : (
            // The key resets the form when another country is chosen.
            <ApiForm key={selected.id} method="PUT" path="/lawyers" fixed={{ countryId: selected.id }} submitLabel={`Save lawyer for ${selected.name}`} success="Saved."
              fields={[
                { name: 'userId', label: 'Person', type: 'select', required: true, options: users.map((u) => ({ value: u.id, label: `${u.name} · ${u.email}` })) },
                { name: 'roleIndex', label: 'Licensed as', type: 'select', numeric: true, required: true, options: filing.map((r) => ({ value: String(r.index), label: `${r.short} · ${r.regulator}` })), hint: 'Only roles that may file applications are listed.' },
                { name: 'licenceNumber', label: 'Licence number', wide: true, maxLength: 64, hint: filing.map((r) => `${r.short}: ${r.idLabel}`).join(' · ') },
                { name: 'practiceAreas', label: 'Practice areas', type: 'checks', required: true, options: AREAS.map(([value, label]) => ({ value, label })), defaultValue: AREAS.map(([v]) => v) },
              ]} />
          )}
        </section>
      ) : null}
    </>
  );
}
