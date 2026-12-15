import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { formatDate } from '@/components/ui';
import { api } from '@/lib/api';
import { StudentProfile } from './student-profile';
import { ROLE_LABEL, type Country, type LawyerRow, type Me } from '@/lib/types';

export const metadata: Metadata = { title: 'Profile' };

const AREAS: Record<string, string> = { study: 'Study', work: 'Work', live: 'Immigration', visit: 'Visit', family: 'Family', other: 'Requests and appeals' };

/** A student's general details, or a lawyer's own details, and nobody else's. The API returns only the caller's profile to a lawyer. */
export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ student?: string }> }) {
  const [sp, me] = await Promise.all([searchParams, api<Me>('/auth/me')]);
  if (me.user.role === 'client') return <StudentProfile />;
  if (me.user.role === 'agent') { if (!sp.student) redirect('/students'); return <StudentProfile clientId={sp.student} />; }
  if (me.user.role !== 'lawyer') redirect('/dashboard');
  const [lawyers, countries] = await Promise.all([api<LawyerRow[]>('/lawyers'), api<Country[]>('/catalog/countries')]);
  const mine = lawyers.find((l) => l.userId === me.user.id);
  const country = countries.find((c) => c.id === mine?.countryId);
  const row = (label: string, value: string) => <div><dt>{label}</dt><dd>{value}</dd></div>;
  return (
    <>
      <header><h1>Profile</h1><p className="muted">Your details as {me.tenant.name} holds them. Ask our team to change anything that is wrong.</p></header>
      <section className="card">
        <h2>Account</h2>
        <dl className="kv" style={{ marginTop: 12 }}>
          {row('Name', me.user.name)}
          {row('Email', me.user.email)}
          {row('Mobile', me.user.phone ?? 'Not given')}
          {row('Role', ROLE_LABEL[me.user.role])}
        </dl>
      </section>
      <section className="card">
        <h2>Licence</h2>
        {mine ? (
          <dl className="kv" style={{ marginTop: 12 }}>
            {row('Country', country?.name ?? mine.countryId)}
            {row('Licensed as', mine.role)}
            {row(mine.idLabel && mine.idLabel !== 'None' ? mine.idLabel : 'Licence number', mine.licenceNumber ?? 'Not required')}
            {row('Practice areas', mine.practiceAreas.map((a) => AREAS[a] ?? a).join(', '))}
            {row('Status', mine.active ? 'Active: cases are assigned to you' : 'Not active')}
            {row('Last sign-in', formatDate(mine.lastLoginAt))}
          </dl>
        ) : <p className="muted">Your country and licence have not been added yet.</p>}
      </section>
      {mine ? (
        <section className="card">
          <div className="row"><h2>Your cases</h2><Link className="btn ghost sm" href="/cases">Open cases</Link></div>
          <dl className="kv" style={{ marginTop: 12 }}>
            {row('In review', String(mine.cases.inReview))}
            {row('Sent back for changes', String(mine.cases.changesRequested))}
            {row('Filed', String(mine.cases.filed))}
          </dl>
        </section>
      ) : null}
    </>
  );
}
