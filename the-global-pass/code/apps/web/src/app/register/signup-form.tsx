'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { NATIONALITIES } from '@/lib/nationalities';

type Role = 'client' | 'lawyer' | 'agent';

/** Self-registration for a student, an agent or a lawyer. A student is signed in at once; agents and lawyers wait for approval. */
export function SignupForm({ role, agency }: { role: Role; agency: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string[]>([]);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const d = new FormData(event.currentTarget);
    setBusy(true);
    setError([]);
    try {
      const res = await fetch('/api/session/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenant: agency, role, name: d.get('name'), email: d.get('email'), password: d.get('password'), phone: String(d.get('phone') ?? '').trim(), nationality: d.get('nationality') || undefined, company: String(d.get('company') ?? '').trim() || undefined }),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string | string[]; pending?: boolean };
      if (!res.ok) {
        setError([body.message ?? 'Registration failed. Try again.'].flat());
        setBusy(false);
      } else if (body.pending) {
        setPending(true);
      } else {
        window.location.assign('/dashboard'); // full load, so every server component sees the new session
      }
    } catch {
      setError(['The service is not reachable. Try again in a moment.']);
      setBusy(false);
    }
  }

  if (pending) {
    return (
      <div className="note ok" role="status" >
        {role === 'agent' ? 'Your agent account is created and waiting for approval. You can sign in once our team has approved it.' : 'Your account is created and waiting for approval. You can sign in once our team has approved it and added your licence.'}
        <p style={{ marginTop: 10 }}><Link href="/login">Back to sign in</Link></p>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit}>
      {role === 'agent' ? (
        <div className="field">
          <label htmlFor="company">Company name</label>
          <input id="company" name="company" type="text" required minLength={2} maxLength={160} autoComplete="organization" />
        </div>
      ) : null}
      <div className="field">
        <label htmlFor="name">{role === 'agent' ? 'Your full name' : 'Full name'}</label>
        <input id="name" name="name" type="text" required minLength={2} maxLength={160} autoComplete="name" />
      </div>
      <div className="field">
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required autoComplete="email" />
      </div>
      <div className="field">
        <label htmlFor="phone">Mobile number</label>
        <input id="phone" name="phone" type="tel" required={role !== 'lawyer'} pattern="\+?[0-9 \(\)\-]{6,24}" maxLength={24} autoComplete="tel" placeholder="+91 98765 43210" aria-describedby="phone-hint" />
        <span className="hint" id="phone-hint">With the country code.</span>
      </div>
      {role === 'agent' ? null : (
        <div className="field">
          <label htmlFor="nationality">Nationality</label>
          <select id="nationality" name="nationality" required={role === 'client'} defaultValue="" autoComplete="country" aria-describedby="nat-hint">
            <option value="" disabled>Choose…</option>
            {NATIONALITIES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
          <span className="hint" id="nat-hint">As on your passport. Your checklists are set up for it.</span>
        </div>
      )}
      <div className="field">
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" aria-describedby="pw-hint" />
        <span className="hint" id="pw-hint">At least 12 characters.</span>
      </div>
      {role === 'lawyer' ? <p className="hint">Our team approves lawyer accounts and adds your country and licence number before you can sign in.</p> : null}
      {role === 'agent' ? <p className="hint">Our team approves agent accounts before you can sign in. After that you can add your students and start their applications.</p> : null}
      {error.length ? (
        <div className="note error" role="alert">
          {error[0]}
          {error.length > 1 ? <ul>{error.slice(1).map((e) => <li key={e}>{e}</li>)}</ul> : null}
        </div>
      ) : null}
      <button type="submit" className="btn amber" disabled={busy}>
        {busy ? 'Creating…' : role === 'lawyer' ? 'Register as a lawyer' : role === 'agent' ? 'Register as an agent' : 'Create my account'}
      </button>
    </form>
  );
}
