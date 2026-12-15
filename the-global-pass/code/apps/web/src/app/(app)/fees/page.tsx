import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { FeeTable } from '@/components/fee-table';
import { Flag } from '@/components/icons';
import { api } from '@/lib/api';
import { isStaffRole, type Country, type Fee, type Me, type ServiceSummary } from '@/lib/types';

export const metadata: Metadata = { title: 'Fees' };

/** Owner and admin set the government fee and the processing fee of every service, one country at a time. */
export default async function FeesPage({ searchParams }: { searchParams: Promise<{ country?: string }> }) {
  const [sp, me, countries] = await Promise.all([searchParams, api<Me>('/auth/me'), api<Country[]>('/catalog/countries')]);
  if (!isStaffRole(me.user.role)) redirect('/dashboard');
  const country = countries.find((c) => c.id === sp.country) ?? countries[0]!;
  const [services, fees] = await Promise.all([api<ServiceSummary[]>(`/catalog/services?countryId=${country.id}`), api<Fee[]>(`/fees?countryId=${country.id}`)]);
  const feeOf = new Map(fees.map((f) => [f.serviceId, f]));
  const items = services.flatMap((s) => (feeOf.get(s.id) ? [{ fee: feeOf.get(s.id)!, name: s.name }] : []));
  const withFee = items.filter((i) => i.fee.total > 0).length;
  const yours = items.filter((i) => i.fee.source === 'agency').length;
  const withProcessing = items.filter((i) => i.fee.processing > 0).length;
  return (
    <>
      <header><h1>Fees</h1><p className="muted">What a client pays before submitting: the government fee plus your processing fee. A service with no fee is submitted without payment.</p></header>
      <nav className="seg" aria-label="Country">
        {countries.map((c) => <Link key={c.id} href={`/fees?country=${c.id}`} aria-current={c.id === country.id ? 'true' : undefined}><Flag id={c.id} /> {c.name}</Link>)}
      </nav>
      <div className="stats">
        <div className="stat"><strong>{withFee}/{items.length}</strong><span>Services with a fee</span><small>clients pay before submitting</small></div>
        <div className="stat"><strong>{withProcessing}</strong><span>With your processing fee</span><small>added on top of the government fee</small></div>
        <div className="stat"><strong>{yours}</strong><span>Edited by you</span><small>the rest use the official fee</small></div>
      </div>
      <section className="card">
        <FeeTable key={country.id} items={items} />
      </section>
      <p className="muted">Official fees are for the main applicant and were last checked on 11 December 2026. They change, so check the authority’s website before relying on a figure. Family members, biometrics and surcharges can add to the total.</p>
    </>
  );
}
