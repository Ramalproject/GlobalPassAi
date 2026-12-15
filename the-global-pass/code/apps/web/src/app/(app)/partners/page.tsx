import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ActionButton } from '@/components/actions';
import { formatDate } from '@/components/ui';
import { api } from '@/lib/api';
import { plural } from '@/lib/case';
import { nationalityName } from '@/lib/nationalities';
import { isStaffRole, type AgentRow, type Me } from '@/lib/types';

export const metadata: Metadata = { title: 'Agents' };

/** Every agent, for the super admin and admins: company, contact details, approval, students and applications. */
export default async function PartnersPage() {
  const me = await api<Me>('/auth/me');
  if (!isStaffRole(me.user.role)) redirect('/dashboard');
  const agents = await api<AgentRow[]>('/agents');
  const waiting = agents.filter((a) => a.status === 'disabled' && !a.lastLoginAt).length;
  return (
    <>
      <header><h1>Agents</h1><p className="muted">Partners who bring students. Each agent sees only their own students. Set what agents pay under Fees.</p></header>
      <section className="card">
        <div className="row"><h2>All agents · {agents.length}</h2><span className={`tag ${waiting ? 'warn' : 'ok'}`}>{waiting ? `${waiting} waiting for approval` : 'Nobody waiting'}</span></div>
        {agents.length ? agents.map((a) => {
          const isNew = a.status === 'disabled' && !a.lastLoginAt;
          return (
            <div className="fgroup" key={a.id}>
              <div className="item" style={{ border: 0, padding: 0 }}>
                <div className="info"><div>
                  <h3>{a.company ?? 'No company name'} · {a.name}</h3>
                  <p className="muted">{a.email}{a.phone ? ` · ${a.phone}` : ''}</p>
                  <p className="muted">Registered {formatDate(a.createdAt)} · last sign-in {formatDate(a.lastLoginAt)}</p>
                  <p className="muted">{plural(a.students.length, 'student')} · {plural(a.cases.total, 'application')}: {a.cases.draft} in progress, {a.cases.inReview} with a lawyer, {a.cases.filed} filed</p>
                </div></div>
                <div className="actions">
                  <span className={`tag ${a.status === 'active' ? 'ok' : isNew ? 'warn' : 'bad'}`}>{a.status === 'active' ? 'Active' : isNew ? 'Waiting for approval' : 'Disabled'}</span>
                  {a.status === 'active'
                    ? <ActionButton method="PATCH" path={`/users/${a.id}`} body={{ status: 'disabled' }} label="Disable" confirm="Confirm disable" />
                    : <ActionButton method="PATCH" path={`/users/${a.id}`} body={{ status: 'active' }} label={isNew ? 'Approve' : 'Enable'} variant={isNew ? 'navy' : 'quiet'} />}
                </div>
              </div>
              {a.students.length ? (
                <div style={{ overflowX: 'auto', marginTop: 10 }}>
                  <table className="dtable" style={{ minWidth: 520 }}>
                    <thead><tr><th scope="col">Student</th><th scope="col">Email</th><th scope="col">Mobile</th><th scope="col">Nationality</th><th scope="col">Applications</th></tr></thead>
                    <tbody>{a.students.map((s) => <tr key={s.id}><td><strong>{s.name}</strong></td><td>{s.email}</td><td>{s.phone ?? '—'}</td><td>{nationalityName(s.nationality) ?? '—'}</td><td>{s.cases}</td></tr>)}</tbody>
                  </table>
                </div>
              ) : <p className="muted" style={{ marginTop: 8 }}>No student added yet.</p>}
            </div>
          );
        }) : <p className="muted">No agent has registered yet. Share the agent registration link from People.</p>}
      </section>
    </>
  );
}
