'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, type FormEvent } from 'react';
import { call, RequestError } from '@/lib/client';
import { ErrorNote } from './actions';

export interface FieldSpec {
  name: string;
  label: string;
  type?: 'text' | 'email' | 'password' | 'url' | 'date' | 'textarea' | 'select' | 'checks' | 'list' | 'number' | 'accept';
  options?: { value: string; label: string }[];
  required?: boolean;
  hint?: string;
  wide?: boolean;
  /** Send the chosen value as a number. */
  numeric?: boolean;
  autoComplete?: string;
  minLength?: number;
  maxLength?: number;
  defaultValue?: string | string[];
}

interface Props {
  method: 'POST' | 'PUT' | 'PATCH';
  path: string;
  fields: FieldSpec[];
  submitLabel: string;
  /** Values sent with every submission, in addition to the fields. */
  fixed?: Record<string, unknown>;
  /** A value from the response that is shown once, such as a new API key. */
  reveal?: { key: string; label: string; also?: { key: string; label: string } };
  success?: string;
  href?: string;
  primary?: boolean;
}

/** A small data-driven form: labels above inputs, native validation, one inline error, one clear result. */
export function ApiForm({ method, path, fields, submitLabel, fixed, reveal, success, href, primary = true }: Props) {
  const router = useRouter();
  const uid = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<RequestError | null>(null);
  const [done, setDone] = useState<Record<string, unknown> | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const body: Record<string, unknown> = { ...fixed };
    for (const f of fields) {
      if (f.type === 'checks') body[f.name] = data.getAll(f.name).map(String);
      else if (f.type === 'accept') body[f.name] = data.get(f.name) === 'on';
      else {
        const raw = String(data.get(f.name) ?? '').trim();
        if (raw === '') continue; // optional and empty: leave it out
        if (f.type === 'list') body[f.name] = raw.split(/[\s,]+/).filter(Boolean);
        else if (f.type === 'number' || f.numeric) body[f.name] = Number(raw);
        else if (f.type === 'date') body[f.name] = new Date(`${raw}T23:59:59Z`).toISOString();
        else body[f.name] = raw;
      }
    }
    const missingChecks = fields.find((f) => f.type === 'checks' && f.required && (body[f.name] as string[]).length === 0);
    if (missingChecks) {
      setError(new RequestError(0, `Choose at least one: ${missingChecks.label}.`));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await call<Record<string, unknown>>(method, path, body);
      setDone(result ?? {});
      form.reset();
      if (href) router.push(href.replace('{id}', typeof result?.id === 'string' ? result.id : ''));
      else router.refresh();
    } catch (err) {
      setDone(null);
      setError(err instanceof RequestError ? err : new RequestError(0, 'Something went wrong. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="stack" noValidate={false}>
      <div className="formgrid">
        {fields.map((f) => {
          const id = `${uid}-${f.name}`;
          const hintId = f.hint ? `${id}-hint` : undefined;
          const common = { id, name: f.name, required: f.required, 'aria-describedby': hintId };
          if (f.type === 'accept') {
            return (
              <label key={f.name} className="check wide">
                <input type="checkbox" name={f.name} required={f.required} /> {f.label}
              </label>
            );
          }
          if (f.type === 'checks') {
            return (
              <fieldset key={f.name} className="field wide">
                <span className="label">
                  {f.label}
                  {f.required ? <span className="req" aria-hidden="true">*</span> : null}
                </span>
                <div className="checks">
                  {f.options?.map((o) => (
                    <label key={o.value} className="check">
                      <input type="checkbox" name={f.name} value={o.value} defaultChecked={Array.isArray(f.defaultValue) && f.defaultValue.includes(o.value)} /> {o.label}
                    </label>
                  ))}
                </div>
                {f.hint ? <span className="hint">{f.hint}</span> : null}
              </fieldset>
            );
          }
          const def = typeof f.defaultValue === 'string' ? f.defaultValue : Array.isArray(f.defaultValue) ? f.defaultValue.join(', ') : undefined;
          return (
            <div key={f.name} className={`field ${f.wide || f.type === 'textarea' ? 'wide' : ''}`}>
              <label htmlFor={id}>
                {f.label}
                {f.required ? <span className="req" aria-hidden="true">*</span> : null}
              </label>
              {f.type === 'textarea' ? (
                <textarea {...common} maxLength={f.maxLength ?? 4000} defaultValue={def} />
              ) : f.type === 'select' ? (
                <select {...common} defaultValue={def ?? ''}>
                  <option value="" disabled>
                    Choose…
                  </option>
                  {f.options?.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input {...common} type={f.type === 'list' || f.type === 'number' || !f.type ? 'text' : f.type} inputMode={f.type === 'number' ? 'numeric' : undefined} autoComplete={f.autoComplete ?? 'off'} minLength={f.minLength} maxLength={f.maxLength ?? 255} defaultValue={def} />
              )}
              {f.hint ? (
                <span className="hint" id={hintId}>
                  {f.hint}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
      {error ? <ErrorNote error={error} /> : null}
      {done && reveal && typeof done[reveal.key] === 'string' ? (
        <div className="note warn" role="status">
          <strong>{reveal.label}</strong> Copy it now. It is not shown again.
          {reveal.also && typeof done[reveal.also.key] === 'string' ? (
            <p style={{ marginTop: 8, fontWeight: 500 }}>
              {reveal.also.label}: <code>{String(done[reveal.also.key])}</code>
            </p>
          ) : null}
          <p className="secret" style={{ marginTop: 8 }}>{String(done[reveal.key])}</p>
        </div>
      ) : done && success ? (
        <div className="note ok" role="status">
          {success}
        </div>
      ) : null}
      <div>
        <button type="submit" className={primary ? 'btn' : 'btn ghost'} disabled={busy}>
          {busy ? 'Saving…' : submitLabel}
        </button>
      </div>
    </form>
  );
}
