import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/components/auth-shell';
import { SignupForm } from '../signup-form';

export const metadata: Metadata = { title: 'Register as a lawyer' };

export default async function Page({ searchParams }: { searchParams: Promise<{ agency?: string }> }) {
  const { agency } = await searchParams;
  const slug = /^[a-z0-9-]{3,63}$/.test(agency ?? '') ? agency! : '';
  const q = slug ? `?agency=${slug}` : '';
  return (
    <AuthShell title="Register as a lawyer" lead="Join The Global Pass to review and file applications." top={{ text: 'Already registered?', label: 'Sign in', href: '/login' }} audience="lawyer">
      <SignupForm role="lawyer" agency={slug} />
      <p className="muted">Are you a student? <Link href={`/register/student${q}`}>Register as a student</Link></p>
    </AuthShell>
  );
}
