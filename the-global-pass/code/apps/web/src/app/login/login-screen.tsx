'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { AuthTop } from '@/components/auth-shell';
import { Icon } from '@/components/icons';
import { Showcase, type Audience } from '@/components/showcase';
import { RequestError, session } from '@/lib/client';

const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const safeNext = (value?: string): string => (value && /^\/(?!\/)[\w\-./?=&%]*$/.test(value) ? value : '/dashboard');

type Who = 'student' | 'agent' | 'lawyer' | 'team';
/** show: which side panel goes with the choice. register: where a new person of that kind signs up; the team is added by the super admin. */
const AUDIENCES: { id: Who; show: Audience; label: string; lead: string; register: [string, string] | null }[] = [
  { id: 'student', show: 'student', label: 'Student', lead: 'Sign in to continue with your applications.', register: ['Register as a student', '/register/student'] },
  { id: 'agent', show: 'agency', label: 'Agent', lead: 'Sign in to add students and work on their applications.', register: ['Register as an agent', '/register/agent'] },
  { id: 'lawyer', show: 'lawyer', label: 'Lawyer', lead: 'Sign in to review and file applications.', register: ['Register as a lawyer', '/register/lawyer'] },
  { id: 'team', show: 'agency', label: 'Team', lead: 'Sign in to manage cases, agents, fees and people.', register: null },
];

/**
 * Sign-in in two steps: who you are (email), then how you prove it (password, or single sign-on where it is set up).
 * The role switch only changes the wording and the showcase; the sign-in itself is the same for everyone.
 */
export function LoginScreen({ next, ssoFailed, agency, apiUrl }: { next?: string; ssoFailed: boolean; agency: string; apiUrl: string }) {
  const [audience, setAudience] = useState<Who>('student');
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState('');
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(ssoFailed ? 'Single sign-on did not complete. Try again.' : null);
  const password = useRef<HTMLInputElement>(null);
  const current = AUDIENCES.find((a) => a.id === audience)!;
  // Single sign-on needs the address it was set up under. It comes with the link (?agency=), never from a field.
  const slug = SLUG.test(agency) ? agency : '';

  useEffect(() => {
    if (step === 2) password.current?.focus();
  }, [step]);

  function toPassword(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!EMAIL.test(email.trim())) return fail('Enter your email address.', 'email');
    setError(null);
    setStep(2);
  }
  function fail(message: string, focus: string): void {
    setError(message);
    document.getElementById(focus)?.focus();
  }

  async function signIn(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await session('login', { tenant: slug, email: email.trim(), password: password.current?.value ?? '' });
      window.location.assign(safeNext(next)); // full load, so every server component sees the new session
    } catch (err) {
      setError(err instanceof RequestError ? err.message : 'Sign-in failed. Try again.');
      setBusy(false);
      password.current?.select();
    }
  }

  function sso(): void {
    if (!slug) return;
    window.location.assign(`${apiUrl}/v1/auth/sso/${slug}/start?redirect=${encodeURIComponent(safeNext(next))}`);
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>): void => setCaps(e.getModifierState('CapsLock'));

  return (
    <div className="auth2">
      <AuthTop text="New to The Global Pass?" label="Register" href={current.register?.[1] ?? '/register'} />
      <div className="auth2-body">
        <main className="auth2-form">
          <div className="seg" role="group" aria-label="I am signing in as">
            {AUDIENCES.map((a) => <button key={a.id} type="button" aria-pressed={a.id === audience} onClick={() => setAudience(a.id)}>{a.label}</button>)}
          </div>
          <div>
            <h1>Welcome back</h1>
            <p className="lead">{current.lead}</p>
          </div>

          {step === 1 ? (
            <form onSubmit={toPassword} className="stepin" noValidate>
              <div className="field">
                <label htmlFor="email">Email</label>
                <input id="email" name="email" type="email" placeholder="you@example.com" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              {error ? <div className="note error" role="alert">{error}</div> : null}
              <button type="submit" className="btn amber between">Continue <Icon name="arrow" size={18} /></button>
              {slug ? <><div className="or">or</div><button type="button" className="btn ghost" onClick={sso}>Continue with single sign-on</button></> : null}
            </form>
          ) : (
            <form onSubmit={signIn} className="stepin">
              <div className="idchip">
                <div style={{ minWidth: 0 }}><strong>{email.trim()}</strong></div>
                <button type="button" onClick={() => { setStep(1); setError(null); }}>Change</button>
              </div>
              {/* Kept in the form so password managers pair the password with the right account. */}
              <input className="sr" type="email" name="email" autoComplete="username" value={email.trim()} readOnly tabIndex={-1} aria-hidden="true" />
              <div className="field">
                <label htmlFor="password">Password</label>
                <div className="pwrow">
                  <input ref={password} id="password" name="password" type={show ? 'text' : 'password'} required autoComplete="current-password" onKeyUp={onKey} onKeyDown={onKey} aria-describedby={caps ? 'caps' : undefined} />
                  <button type="button" onClick={() => setShow((v) => !v)} aria-pressed={show} aria-label={show ? 'Hide password' : 'Show password'}>{show ? 'Hide' : 'Show'}</button>
                </div>
                {caps ? <span className="caps" id="caps" role="status">Caps Lock is on</span> : null}
              </div>
              {error ? <div className="note error" role="alert">{error}</div> : null}
              <button type="submit" className="btn amber between" disabled={busy}>
                {busy ? 'Signing in…' : 'Sign in'}
                {busy ? <span className="spin" aria-hidden="true" /> : <Icon name="arrow" size={18} />}
              </button>
              <p className="muted">Forgot it? Ask our team to set a new password.{slug ? <> <button type="button" className="linkbtn" onClick={sso}>Use single sign-on instead</button></> : null}</p>
            </form>
          )}

          {current.register ? <p className="muted">New here? <Link href={current.register[1]}>{current.register[0]}</Link></p> : <p className="muted">Team accounts are created by the super admin.</p>}
          <div className="assure">
            <Icon name="shield" size={16} />
            <span>Protected sign-in. An account locks for 15 minutes after repeated wrong passwords, and your session is kept in a cookie that page scripts cannot read.</span>
          </div>
        </main>
        <Showcase audience={current.show} />
      </div>
    </div>
  );
}
