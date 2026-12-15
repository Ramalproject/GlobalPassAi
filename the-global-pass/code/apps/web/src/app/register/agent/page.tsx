import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/components/auth-shell';
import { SignupForm } from '../signup-form';

export const metadata: Metadata = { title: 'Register as an agent' };

/** A partner agent signs up here. The account works once the super admin or an admin has approved it. */
export default async function Page({ searchParams }: { searchParams: Promise<{ agency?: string }> }) {
  const { agency } = await searchParams;
  const slug = /^[a-z0-9-]{3,63}$/.test(agency ?? '') ? agency! : '';
  return (
    <AuthShell title="Register as an agent" lead="Add your students, start their applications and follow every step." top={{ text: 'Already registered?', label: 'Sign in', href: '/login' }} audience="agency">
      <SignupForm role="agent" agency={slug} />
      <p className="muted">Are you a student? <Link href="/register/student">Register as a student</Link></p>
    </AuthShell>
  );
}
