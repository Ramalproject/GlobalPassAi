import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/components/auth-shell';

export const metadata: Metadata = { title: 'Register' };

/** Who can register themselves. Team accounts are created by the super admin. */
export default function RegisterPage() {
  return (
    <AuthShell title="Create your account" lead="Choose how you work with The Global Pass." top={{ text: 'Already registered?', label: 'Sign in', href: '/login' }} audience="student">
      <Link className="btn amber" href="/register/student">I am a student</Link>
      <Link className="btn ghost" href="/register/agent">I am an agent</Link>
      <Link className="btn ghost" href="/register/lawyer">I am a lawyer</Link>
      <p className="muted">Agents and lawyers can sign in once our team has approved the account.</p>
    </AuthShell>
  );
}
