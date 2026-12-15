import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from './icons';
import { Showcase, type Audience } from './showcase';

export function AuthTop({ text, label, href }: { text: string; label: string; href: string }) {
  return (
    <header className="auth2-top">
      <Link href="/login" className="brand" aria-label="The Global Pass, sign in" style={{ textDecoration: 'none' }}><Logo /></Link>
      <div className="cta"><span>{text}</span><Link className="btn ghost" href={href}>{label}</Link></div>
    </header>
  );
}

/** Shared frame of the registration pages: the form on the left, the product showcase on the right. */
export function AuthShell({ title, lead, top, audience = 'student', children }: { title: string; lead: string; top: { text: string; label: string; href: string }; audience?: Audience; children: ReactNode }) {
  return (
    <div className="auth2">
      <AuthTop {...top} />
      <div className="auth2-body">
        <main className="auth2-form">
          <div>
            <h1>{title}</h1>
            <p className="lead">{lead}</p>
          </div>
          {children}
        </main>
        <Showcase audience={audience} />
      </div>
    </div>
  );
}
