import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionButton } from '@/components/actions';
import { Flag, Icon, metaOf } from '@/components/icons';
import { formatDate } from '@/components/ui';
import { api } from '@/lib/api';
import { plural } from '@/lib/case';
import { loadCases } from '@/lib/data';
import type { Country, LawyerRow, Me } from '@/lib/types';

export const metadata: Metadata = { title: 'Desk' };

/** The review queue: complete applications waiting for a licensed representative, one destination at a time. */
export default async function DeskPage({ searchParams }: { searchParams: Promise<{ country?: string }> }) {
  const sp = await searchParams;
  const [me, countries, lawyers, review, filed] = await Promise.all([
    api<Me>('/auth/me'), api<Country[]>('/catalog/countries'), api<LawyerRow[]>('/lawyers'), loadCases('status=in_review', 100), loadCases('status=filed', 1),
  ]);
  const country = countries.find((c) => c.id === (sp.country ?? me.lawyer?.countryId)) ?? countries[0];
  if (!country) return <section className="card empty"><p className="muted">No countries are configured.</p></section>;
  const queue = review.views.filter((c) => c.country.id === country.id);
  const team = lawyers.filter((l) => l.countryId === country.id && l.active);
  const staff = me.user.role !== 'lawyer';
  return (
    <>
      <header><h1>Desk</h1><p className="muted">Cases ready for review, by destination. For every case at every stage, open Cases.</p></header>
      <div className="cols">
        <div className="wide">
          <section className="card">
            <p className="sub" style={{ padding: 0 }}>Destination</p>
            <div className="countries">
              {countries.map((c) => {
                const n = review.views.filter((v) => v.country.id === c.id).length;
                return <Link key={c.id} className="country" style={{ color: 'inherit' }} aria-current={c.id === country.id ? 'true' : undefined} href={`/desk?country=${c.id}`}><Flag id={c.id} />{c.name}{n ? <span className="tag warn">{n}</span> : null}</Link>;
              })}
            </div>
          </section>
          <section className="card">
            <div className="row"><h2>Review queue · {queue.length}</h2><span className="tag ok">{filed.list.total} filed in total</span></div>
            {queue.length ? queue.map((c) => (
              <div className="item" key={c.id}>
                <div className="info">
                  <span className={`tile t-${metaOf(c.service.base)[1]}`}><Icon name={metaOf(c.service.base)[0]} /></span>
                  <div>
                    <h3>{c.service.name}</h3>
                    <p className="muted">
                      {c.client.name} · {c.progress.total} required documents on file · {plural(c.forms.length, 'form')} prepared
                      {c.lawyerAssigned && c.lawyer ? ` · Assigned to ${c.lawyer.name}` : ''}
                      {c.consent ? ` · Consent signed by ${c.consent.signedName} on ${formatDate(c.consent.signedAt)}` : ''}
                      {c.unreadMessages ? ` · ${plural(c.unreadMessages, 'unread message')}` : ''}
                    </p>
                  </div>
                </div>
                <div className="actions">
                  <Link className="btn ghost" href={`/cases/${c.id}?tab=msg`}>Ask or request consent</Link>
                  <Link className="btn ghost" href={`/cases/${c.id}`}>Open</Link>
                  <ActionButton method="POST" path={`/cases/${c.id}/request-changes`} label="Request changes" confirm="Confirm: send back" />
                  <ActionButton method="POST" path={`/cases/${c.id}/file`} label="Approve and file" confirm="Confirm: mark as filed" variant="navy" disabled={!team.length} />
                </div>
              </div>
            )) : <p className="muted">No cases waiting. A case arrives here when a client submits a complete application for legal review.</p>}
            {queue.length && !team.length ? <p className="muted">Add a lawyer for {country.name} to approve and file.</p> : null}
          </section>
          <div className="next"><Icon name="shield" size={18} /><span>{country.agents.rule}</span></div>
          <p className="muted">Who can act in {country.name}, how a client appoints you and your duties are on the <Link href={`/agents?country=${country.id}`}>Agents page</Link>.</p>
        </div>
        <aside className="guide" aria-label={`Lawyers for ${country.name}`} style={{ minHeight: 0 }}>
          <h2>Lawyers for {country.name}</h2>
          <p className="muted">{team.length ? `${plural(team.length, 'lawyer')} registered for ${country.name}. Only they receive ${country.name} cases.` : `No lawyer is registered for ${country.name}. Its cases cannot be assigned or filed.`}</p>
          {team.map((l) => <div className="bot" key={l.id}><p><strong>{l.name}</strong></p><p>{l.role}{l.licenceNumber ? ` · ${l.licenceNumber}` : ''}</p><p>{l.practiceAreas.join(', ')}</p></div>)}
          {staff ? <Link className="btn amber" href={`/lawyers?country=${country.id}`}>{team.length ? 'Manage lawyers' : 'Add a lawyer'}</Link> : null}
        </aside>
      </div>
    </>
  );
}
