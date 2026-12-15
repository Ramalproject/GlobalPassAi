import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ApiForm } from '@/components/api-form';
import { Flag, Icon } from '@/components/icons';
import { api } from '@/lib/api';
import { loadCases } from '@/lib/data';
import { NATIONALITIES, nationalityName } from '@/lib/nationalities';
import type { CaseView, Me, UserRow } from '@/lib/types';

export const metadata: Metadata = { title: 'My students' };

const FILTERS = [['all', 'All'], ['action', 'Need action'], ['none', 'No application']] as const;
const needsAction = (c: CaseView): boolean => c.status === 'draft' || c.status === 'changes_requested';
const STATUS: Record<CaseView['status'], [string, string]> = { draft: ['In preparation', 'warn'], changes_requested: ['Changes requested', 'warn'], in_review: ['With lawyer', ''], filed: ['Filed', 'ok'] };
const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
const initials = (name: string): string => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('');

/** What one application is waiting for, in the agent's terms. */
function next(c: CaseView): string {
  if (c.status === 'filed') return 'Filed. Waiting for the decision.';
  if (c.status === 'in_review') return 'With the lawyer for review.';
  if (c.status === 'changes_requested') return 'The lawyer asked for changes.';
  const forms = c.forms.filter((f) => !f.complete).length;
  const need = [c.progress.missing.length ? count(c.progress.missing.length, 'document') : '', forms ? count(forms, 'form') : '', c.consent ? '' : 'student consent'].filter(Boolean);
  return need.length ? `Still needed: ${need.join(', ')}.` : 'Ready to submit.';
}

/** An agent's own students: a summary, then each student with their applications, status and next step. */
export default async function StudentsPage({ searchParams }: { searchParams: Promise<{ q?: string; show?: string }> }) {
  const [sp, me] = await Promise.all([searchParams, api<Me>('/auth/me')]);
  if (me.user.role !== 'agent') redirect('/dashboard');
  const [students, { views }] = await Promise.all([api<UserRow[]>('/agent/students'), loadCases('', 100)]);
  const q = (sp.q ?? '').trim().slice(0, 80), needle = q.toLowerCase();
  const show = FILTERS.find(([id]) => id === sp.show)?.[0] ?? 'all';
  const rows = students.map((s) => ({ s, apps: views.filter((c) => c.client.id === s.id) }));
  const fits = { all: () => true, action: (r: (typeof rows)[number]) => r.apps.some(needsAction), none: (r: (typeof rows)[number]) => !r.apps.length };
  const shown = rows.filter((r) => fits[show](r) && (!needle || [r.s.name, r.s.email, r.s.phone ?? ''].some((v) => v.toLowerCase().includes(needle))));
  const acting = views.filter(needsAction).length;
  const link = (id: string): string => `/students?${new URLSearchParams({ ...(id === 'all' ? {} : { show: id }), ...(q ? { q } : {}) }).toString()}`;
  return (
    <>
      <header><h1>My students</h1><p className="muted">Add your students, start their applications and follow each one to the decision.</p></header>
      <details className="card addstu" open={!students.length}>
        <summary className="btn">Add student</summary>
        <ApiForm method="POST" path="/agent/students" submitLabel="Add student" success="Student added."
          fields={[
            { name: 'name', label: 'Full name, as on the passport', required: true, minLength: 2, maxLength: 160 },
            { name: 'email', label: 'Student email', type: 'email', required: true },
            { name: 'phone', label: 'Mobile number', required: true, maxLength: 24, hint: 'With the country code, for example +91 98765 43210.' },
            { name: 'nationality', label: 'Nationality', type: 'select', required: true, options: NATIONALITIES.map(([value, label]) => ({ value, label })) },
            { name: 'password', label: 'First password for the student', type: 'password', required: true, minLength: 12, maxLength: 128, autoComplete: 'new-password', hint: 'At least 12 characters. Give it to the student: they sign in with it to sign the consent.' },
          ]} />
      </details>
      <div className="stats">
        <div className="stat"><strong>{students.length}</strong><span>Students</span><small>in {me.user.company ?? 'your company'}</small></div>
        <div className="stat"><strong>{views.length}</strong><span>Applications</span><small>started for them</small></div>
        <div className="stat"><strong>{acting}</strong><span>Need your action</span><small>documents, forms or consent</small></div>
        <div className="stat"><strong>{views.length - acting}</strong><span>With the lawyer</span><small>in review or filed</small></div>
      </div>
      <div className="row">
        <nav className="seg" aria-label="Show">
          {FILTERS.map(([id, name]) => <Link key={id} href={link(id)} aria-current={show === id ? 'true' : undefined}>{name} ({rows.filter(fits[id]).length})</Link>)}
        </nav>
        <form action="/students" role="search" className="search">
          <Icon name="search" size={18} />
          {show === 'all' ? null : <input type="hidden" name="show" value={show} />}
          <label className="sr" htmlFor="sq">Search students</label>
          <input id="sq" name="q" type="search" placeholder="Search name, email or mobile" defaultValue={q} autoComplete="off" maxLength={80} />
        </form>
      </div>
      {shown.length ? (
        <section className="card clist">
          {shown.map(({ s, apps }) => {
            const n = apps.filter(needsAction).length;
            return (
              <article className="stu" key={s.id}>
                <div className="stu-head">
                  <span className="avatar" aria-hidden="true">{initials(s.name)}</span>
                  <div className="stu-id"><h2>{s.name}</h2><p className="muted">{[s.email, s.phone, nationalityName(s.nationality)].filter(Boolean).join(' · ')}</p></div>
                  <div className="actions">
                    {n ? <span className="tag warn">{n} need action</span> : null}
                    <span className="tag">{apps.length ? count(apps.length, 'application') : 'No application yet'}</span>
                    <Link className="btn ghost sm" href={`/profile?student=${s.id}`}>Profile</Link>
                    <Link className={`btn ${apps.length ? 'ghost' : ''} sm`} href={`/services?student=${s.id}`}>New application</Link>
                  </div>
                </div>
                {apps.length ? (
                  <div className="apps">
                    {apps.map((c) => (
                      <Link className="app" key={c.id} href={`/cases/${c.id}`}>
                        <Flag id={c.country.id} />
                        <span className="app-name"><strong>{c.service.name}</strong><span className="muted">{c.country.name}</span></span>
                        <span><span className={`tag ${STATUS[c.status][1]}`}>{STATUS[c.status][0]}</span></span>
                        <span className="app-docs"><span className="track"><i style={{ width: `${c.progress.percent}%` }} /></span><span className="muted">{c.progress.have} of {c.progress.total} documents</span></span>
                        <span className="app-next muted">{next(c)}</span>
                        <Icon name="arrow" size={16} />
                      </Link>
                    ))}
                  </div>
                ) : null}
              </article>
            );
          })}
        </section>
      ) : (
        <section className="card empty">
          <p className="muted">{students.length ? 'No student matches. Clear the search or choose All.' : 'No student yet. Add your first one above.'}</p>
          {students.length ? <Link className="btn ghost sm" href="/students">Show all students</Link> : null}
        </section>
      )}
    </>
  );
}
