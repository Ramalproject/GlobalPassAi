'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { call, RequestError } from '@/lib/client';
import type { Profile } from '@/lib/types';
import { ErrorNote } from './actions';

/** The profile as one form: every section visible, one Save. Only the details that changed are sent. */
export function ProfileForm({ profile, clientId }: { profile: Profile; clientId?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<RequestError | null>(null);
  const [saved, setSaved] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const answers: Record<string, string> = {};
    for (const f of profile.sections.flatMap((s) => s.fields)) {
      const value = String(data.get(f.key) ?? '').trim();
      if (value !== f.value) answers[f.key] = value;
    }
    setError(null); setSaved(false);
    if (!Object.keys(answers).length) { setSaved(true); return; }
    setBusy(true);
    try {
      await call('PUT', `/profile${clientId ? `?clientId=${clientId}` : ''}`, { answers });
      setSaved(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof RequestError ? err : new RequestError(0, 'The profile could not be saved. Try again.'));
    } finally { setBusy(false); }
  }

  return (
    <form onSubmit={onSubmit} className="profile" onChange={() => setSaved(false)}>
      {profile.sections.map((s) => (
        <section className="card" key={s.id} aria-labelledby={`p-${s.id}`}>
          <h2 id={`p-${s.id}`}>{s.title}</h2>
          <div className="sgrid">
            {s.fields.map((f) => (
              <div className="field" key={f.key}>
                <label htmlFor={`pf-${f.key}`}>{f.label}</label>
                {f.options ? (
                  <select id={`pf-${f.key}`} name={f.key} defaultValue={f.value}>
                    <option value="">Choose</option>
                    {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                ) : <input id={`pf-${f.key}`} name={f.key} type={f.type === 'date' ? 'date' : 'text'} defaultValue={f.value} maxLength={2000} autoComplete="off" />}
                {f.value && !f.confirmed ? <small className="muted">Read from an uploaded document. Check it.</small> : null}
              </div>
            ))}
          </div>
        </section>
      ))}
      <div className="savebar">
        <span className="muted" role="status">{saved ? 'Saved. Your application forms now use these details.' : 'Every application form uses these details.'}</span>
        <button className="btn" type="submit" disabled={busy} aria-busy={busy}>{busy ? 'Saving…' : 'Save profile'}</button>
      </div>
      {error ? <ErrorNote error={error} /> : null}
    </form>
  );
}
