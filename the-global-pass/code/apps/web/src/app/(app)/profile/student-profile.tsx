import Link from 'next/link';
import { ProfileForm } from '@/components/profile-form';
import { api } from '@/lib/api';
import type { Profile } from '@/lib/types';

/** A student's profile: the general details every application asks for, entered once. An agent opens it for one of their students. */
export async function StudentProfile({ clientId }: { clientId?: string }) {
  const profile = await api<Profile>(`/profile${clientId ? `?clientId=${encodeURIComponent(clientId)}` : ''}`);
  const { account: a, progress: p } = profile;
  const row = (label: string, value: string) => <div><dt>{label}</dt><dd>{value}</dd></div>;
  return (
    <>
      <header>
        <h1>{clientId ? `${a.name}: profile` : 'My profile'}</h1>
        <p className="muted">Fill this once. Every application form {clientId ? 'of this student ' : ''}uses these details, so nothing is typed twice.</p>
      </header>
      <section className="card">
        <div className="row"><h2>{p.filled} of {p.total} details filled</h2><span className={`tag ${p.percent === 100 ? 'ok' : 'warn'}`}>{p.percent}% complete</span></div>
        <span className="track" style={{ flex: 'none' }}><i style={{ width: `${p.percent}%` }} /></span>
      </section>
      <section className="card">
        <div className="row"><h2>Account</h2>{clientId ? <Link className="btn ghost sm" href="/students">All students</Link> : null}</div>
        <dl className="kv">
          {row('Name', a.name)}
          {row('Email', a.email)}
          {row('Mobile', a.phone ?? 'Not given')}
          {row('Nationality', a.nationality ?? 'Not given')}
        </dl>
        <p className="muted">These come from the account. Ask our team to change them.</p>
      </section>
      <ProfileForm key={a.id} profile={profile} clientId={clientId} />
    </>
  );
}
