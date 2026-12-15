import type { Metadata } from 'next';
import Link from 'next/link';
import { Guide } from '@/components/guide';
import { Flag, Icon, metaOf } from '@/components/icons';
import { StudentPicker } from '@/components/student-picker';
import { api, apiOptional } from '@/lib/api';
import { statusTag } from '@/lib/case';
import { loadCases } from '@/lib/data';
import { money } from '@/components/ui';
import type { Country, Fee, Me, ServiceSummary, UserRow } from '@/lib/types';

export const metadata: Metadata = { title: 'Services' };

export default async function ServicesPage({ searchParams }: { searchParams: Promise<{ country?: string; category?: string; q?: string; student?: string }> }) {
  const sp = await searchParams;
  const [me, countries] = await Promise.all([api<Me>('/auth/me'), api<Country[]>('/catalog/countries')]);
  const country = countries.find((c) => c.id === sp.country) ?? countries[0];
  if (!country) return <section className="card empty"><p className="muted">No countries are configured.</p></section>;
  const q = (sp.q ?? '').trim().slice(0, 80);
  const category = country.categories.find((c) => c.id === sp.category) ?? country.categories[0]!;
  const isClient = me.user.role === 'client';
  const [all, mine, fees] = await Promise.all([api<ServiceSummary[]>(`/catalog/services?countryId=${country.id}`), isClient ? loadCases('', 50).then((r) => r.views) : Promise.resolve([]), api<Fee[]>(`/fees?countryId=${country.id}`)]);
  const feeOf = new Map(fees.map((f) => [f.serviceId, f]));
  // An agent chooses the student first; the choice follows them to the service page.
  const students = me.user.role === 'agent' ? ((await apiOptional<UserRow[]>('/agent/students')) ?? []).filter((u) => u.status === 'active') : [];
  const student = students.find((u) => u.id === sp.student) ?? students[0];
  const forQ = student ? `?student=${student.id}` : '', keep = student ? `&student=${student.id}` : '';
  const needle = q.toLowerCase();
  const list = q ? all.filter((s) => `${s.name} ${s.who}`.toLowerCase().includes(needle)) : all.filter((s) => s.categories.includes(category.id));
  const started = new Map(mine.map((c) => [c.service.id, c]));
  return (
    <>
      <header><h1>{isClient ? 'Start a new application' : 'Services'}</h1><p className="muted">Choose a destination, then what {isClient ? 'you want' : 'the client wants'} to do there.</p></header>
      {me.user.role === 'agent' ? (
        <section className="card forbar">
          <div><h2>Who is this application for?</h2><p className="muted">{student ? 'Choose the student, then open a service and start it for them.' : 'Add a student first, then start an application for them.'}</p></div>
          {student ? <StudentPicker students={students} value={student.id} path="/services" query={{ country: country.id, ...(q ? { q } : { category: category.id }) }} /> : null}
          <Link className="btn ghost sm" href="/students">Add a student</Link>
        </section>
      ) : null}
      <div className="cols">
        <div className="wide">
          <section className="card">
            <p className="sub" style={{ padding: 0 }}>Destination</p>
            <div className="countries">
              {countries.map((c) => <Link key={c.id} className="country" style={{ color: 'inherit' }} aria-current={c.id === country.id ? 'true' : undefined} href={`/services?country=${c.id}${keep}`}><Flag id={c.id} />{c.name}</Link>)}
            </div>
          </section>
          <section className="card">
            <p className="sub" style={{ padding: 0 }}>Pathways in {country.name}</p>
            <div className="paths">
              {country.categories.map((cat) => {
                const n = all.filter((s) => s.categories.includes(cat.id)).length;
                return (
                  <Link key={cat.id} className="path" aria-current={!q && cat.id === category.id ? 'true' : undefined} href={`/services?country=${country.id}&category=${cat.id}${keep}`}>
                    <span className="tile"><Icon name={metaOf(cat.base)[0]} /></span>
                    <span><strong>{cat.name}</strong><small>{n} service{n === 1 ? '' : 's'}</small></span>
                  </Link>
                );
              })}
            </div>
          </section>
          <div className="row">
            <h2>{q ? `${list.length} result${list.length === 1 ? '' : 's'} in ${country.name}` : `${category.name} · ${list.length} service${list.length === 1 ? '' : 's'}`}</h2>
            <form action="/services" role="search" className="search">
              <Icon name="search" size={18} />
              <input type="hidden" name="country" value={country.id} />
              {student ? <input type="hidden" name="student" value={student.id} /> : null}
              <label className="sr" htmlFor="q">Search services</label>
              <input id="q" name="q" type="search" placeholder="Search services" defaultValue={q} autoComplete="off" maxLength={80} />
            </form>
          </div>
          {list.length ? (
            <div className="grid">
              {list.map((s) => {
                const [ic, tint] = metaOf(s.base);
                const c = started.get(s.id);
                const st = c ? statusTag(c) : null;
                return (
                  <article className="svc" key={s.id}>
                    <div className="row">
                      <span className={`tile t-${tint}`}><Icon name={ic} /></span>
                      <span className="row" style={{ gap: 6 }}>{s.employerLed ? <span className="tag">Employer</span> : null}{st ? <span className={`tag ${st[1]}`}>{st[0]}</span> : null}</span>
                    </div>
                    <div><h3>{s.name}</h3><p className="who">{s.who}</p></div>
                    <p className="meta">{s.requiredDocuments} document{s.requiredDocuments === 1 ? '' : 's'} · {s.clientForms} form{s.clientForms === 1 ? '' : 's'} to fill{feeOf.get(s.id)?.total ? ` · Fees ${money(feeOf.get(s.id)!.total, feeOf.get(s.id)!.currency)}` : ''}</p>
                    <Link className="apply" href={c ? `/cases/${c.id}` : `/services/${encodeURIComponent(s.id)}${forQ}`} aria-label={`${c ? 'Continue' : isClient ? 'Apply now' : 'Open'}: ${s.name}`}>
                      {c ? 'Continue' : isClient ? 'Apply now' : 'Open'}<Icon name="arrow" size={18} />
                    </Link>
                  </article>
                );
              })}
            </div>
          ) : <section className="card empty"><p className="muted">No service matches that search.</p></section>}
        </div>
        <Guide key={country.id} country={country.name} mode="services" items={all.map((s) => ({ id: s.id, title: s.name, text: s.who, href: `/services/${encodeURIComponent(s.id)}${forQ}` }))} />
      </div>
    </>
  );
}
