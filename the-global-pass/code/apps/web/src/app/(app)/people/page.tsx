import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { ActionButton } from '@/components/actions';
import { ApiForm } from '@/components/api-form';
import { formatDate } from '@/components/ui';
import { api } from '@/lib/api';
import { nationalityName } from '@/lib/nationalities';
import { ROLE_LABEL, type Me, type UserRow } from '@/lib/types';

export const metadata: Metadata = { title: 'People' };


export default async function PeoplePage() {
  const [me, users] = await Promise.all([api<Me>('/auth/me'), api<UserRow[]>('/users')]);
  const byId = new Map(users.map((u) => [u.id, u]));
  const h = await headers();
  const webUrl = `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000'}`;
  return (
    <>
      <header><h1>People</h1><p className="muted">Your team, agents, lawyers and students. Agents and lawyers who register wait here for approval.</p></header>
      <section className="card">
        <h2>Everyone at {me.tenant.name} · {users.length}</h2>
        {users.map((u) => (
          <div className="item" key={u.id}>
            <div className="info"><div><h3>{u.name}{u.company ? ` · ${u.company}` : ''}</h3><p className="muted">{u.agentId ? `Student of ${byId.get(u.agentId)?.company ?? byId.get(u.agentId)?.name ?? 'an agent'} · ` : ''}{u.email}{u.phone ? ` · ${u.phone}` : ''}{nationalityName(u.nationality) ? ` · ${nationalityName(u.nationality)}` : ''} · last seen {formatDate(u.lastLoginAt)}</p></div></div>
            <div className="actions">
              <span className="tag">{ROLE_LABEL[u.role]}</span>
              {u.status === 'disabled' ? ((u.role === 'lawyer' || u.role === 'agent') && !u.lastLoginAt ? <span className="tag warn">Waiting for approval</span> : <span className="tag bad">Disabled</span>) : <span className="tag">{u.sso ? 'Single sign-on' : 'Password'}</span>}
              {u.role === 'superadmin' || u.id === me.user.id ? null : u.status === 'active'
                ? <ActionButton method="PATCH" path={`/users/${u.id}`} body={{ status: 'disabled' }} label="Disable" confirm="Confirm disable" />
                : <ActionButton method="PATCH" path={`/users/${u.id}`} body={{ status: 'active' }} label={(u.role === 'lawyer' || u.role === 'agent') && !u.lastLoginAt ? 'Approve' : 'Enable'} variant={(u.role === 'lawyer' || u.role === 'agent') && !u.lastLoginAt ? 'navy' : 'quiet'} />}
            </div>
          </div>
        ))}
      </section>
      <section className="card">
        <h2>Registration links</h2>
        <p className="muted">Share these so people can register themselves. A student can use the portal at once. An agent or a lawyer waits here for your approval. After approving a lawyer, add their country and licence under Lawyers.</p>
        <div className="item"><div className="info"><div><h3>Students</h3><p className="muted">{webUrl}/register/student</p></div></div><div className="actions"><a className="btn ghost" href={`/register/student`} target="_blank" rel="noopener noreferrer">Open</a></div></div>
        <div className="item"><div className="info"><div><h3>Agents</h3><p className="muted">{webUrl}/register/agent</p></div></div><div className="actions"><a className="btn ghost" href={`/register/agent`} target="_blank" rel="noopener noreferrer">Open</a></div></div>
        <div className="item"><div className="info"><div><h3>Lawyers</h3><p className="muted">{webUrl}/register/lawyer</p></div></div><div className="actions"><a className="btn ghost" href={`/register/lawyer`} target="_blank" rel="noopener noreferrer">Open</a></div></div>
      </section>
      <section className="card">
        <h2>Add a person</h2>
        <ApiForm method="POST" path="/users" submitLabel="Add person" success="Added."
          fields={[
            { name: 'name', label: 'Full name', required: true, minLength: 2, maxLength: 160 },
            { name: 'email', label: 'Email', type: 'email', required: true },
            { name: 'role', label: 'Role', type: 'select', required: true, options: [{ value: 'client', label: 'Student' }, { value: 'agent', label: 'Agent' }, { value: 'lawyer', label: 'Lawyer' }, { value: 'admin', label: 'Admin' }] },
            { name: 'company', label: 'Company name (agents)', maxLength: 160 },
            { name: 'password', label: 'Initial password', type: 'password', minLength: 12, maxLength: 128, autoComplete: 'new-password', hint: 'At least 12 characters. Leave empty for people who only use single sign-on.' },
          ]} />
      </section>
    </>
  );
}
