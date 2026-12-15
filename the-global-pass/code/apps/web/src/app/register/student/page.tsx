import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/components/auth-shell';
import { SignupForm } from '../signup-form';

export const metadata: Metadata = { title: 'Register as a student' };

export default async function Page({ searchParams }: { searchParams: Promise<{ agency?: string }> }) {
  const { agency } = await searchParams;
  const slug = /^[a-z0-9-]{3,63}$/.test(agency ?? '') ? agency! : '';
  const q = slug ? `?agency=${slug}` : '';
  return (
    <AuthShell title="Register as a student" lead="Create your account to start and track your visa applications." top={{ text: 'Already registered?', label: 'Sign in', href: '/login' }} audience="student">
      <SignupForm role="client" agency={slug} />
      <p className="muted">Bringing students to us? <Link href={`/register/agent${q}`}>Register as an agent</Link> · Are you a lawyer? <Link href={`/register/lawyer${q}`}>Register as a lawyer</Link></p>
    </AuthShell>
  );
}
