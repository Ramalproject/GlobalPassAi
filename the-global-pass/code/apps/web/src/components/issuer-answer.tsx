'use client';

import { useState, type FormEvent } from 'react';

/** The issuer's answer to a verification request. Sent once: the link stops working afterwards. */
export function IssuerAnswer({ token, document }: { token: string; document: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<'confirm' | 'deny' | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const answer = data.get('answer');
    if (answer !== 'confirm' && answer !== 'deny') { setError('Choose one of the two answers.'); return; }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/verify/${token}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answer, name: String(data.get('name') ?? ''), title: String(data.get('title') ?? ''), note: String(data.get('note') ?? '') || undefined }),
      });
      if (res.ok) setDone(answer);
      else {
        const body = (await res.json().catch(() => null)) as { message?: string | string[] } | null;
        setError([body?.message ?? 'Your answer was not recorded. Try again.'].flat().join(' '));
      }
    } catch {
      setError('Your answer was not recorded. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  if (done) return <p className="tag ok" role="status" style={{ maxWidth: 'none', whiteSpace: 'normal', padding: '10px 14px' }}>Thank you. Your answer is recorded: you {done === 'confirm' ? 'confirmed' : 'did not confirm'} this document. You can close this page.</p>;
  return (
    <form onSubmit={onSubmit}>
      <fieldset style={{ border: 0, padding: 0, display: 'grid', gap: 8 }}>
        <legend style={{ fontWeight: 700, marginBottom: 8 }}>Did your organisation issue this {document.toLowerCase()}, and is it unaltered?</legend>
        <label className="pcheck"><input type="radio" name="answer" value="confirm" required /> <span>Yes. We issued it and the content matches our records.</span></label>
        <label className="pcheck"><input type="radio" name="answer" value="deny" /> <span>No. We did not issue it, or it has been changed.</span></label>
      </fieldset>
      <label htmlFor="ia-name">Your full name<input id="ia-name" className="fin" name="name" required minLength={2} maxLength={160} autoComplete="name" /></label>
      <label htmlFor="ia-title">Your position<input id="ia-title" className="fin" name="title" required minLength={2} maxLength={160} autoComplete="organization-title" /></label>
      <label htmlFor="ia-note">Anything we should know (optional)<textarea id="ia-note" className="fin" name="note" rows={3} maxLength={500} style={{ height: 'auto', padding: '10px 12px' }} /></label>
      {error ? <p className="tag bad" role="alert" style={{ maxWidth: 'none', whiteSpace: 'normal' }}>{error}</p> : null}
      <button className="btn" type="submit" disabled={busy} aria-busy={busy}>{busy ? 'Sending…' : 'Send answer'}</button>
    </form>
  );
}
