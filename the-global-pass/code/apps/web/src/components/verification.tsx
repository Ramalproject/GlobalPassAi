'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, type FormEvent } from 'react';
import { call, RequestError } from '@/lib/client';

const KINDS: [string, string][] = [['bank', 'Bank'], ['ca', 'Chartered accountant'], ['employer', 'Employer'], ['school', 'School or university'], ['other', 'Other issuer']];

/** Asks whoever issued a document to confirm it by email. Opens in place under the document. */
export function AskIssuer({ caseId, docKey, name, forClient }: { caseId: string; docKey: string; name: string; forClient: boolean }) {
  const router = useRouter();
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await call('POST', `/cases/${caseId}/verification/${encodeURIComponent(docKey)}/ask`, {
        kind: String(data.get('kind')), name: String(data.get('name')), email: String(data.get('email')),
        reference: String(data.get('reference') ?? '') || undefined, consent: data.get('consent') === 'on',
      });
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof RequestError ? err.message : 'The request was not saved. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (!open) return <button type="button" className="btn ghost sm" onClick={() => setOpen(true)} aria-label={`Ask the issuer to confirm ${name}`}>Ask issuer to confirm</button>;
  return (
    <form className="askform" onSubmit={onSubmit} aria-label={`Who issued ${name}`}>
      <label htmlFor={`${uid}k`}>Issued by<select id={`${uid}k`} className="fin" name="kind" defaultValue="bank">{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <label htmlFor={`${uid}n`}>Name of the bank, firm or organisation<input id={`${uid}n`} className="fin" name="name" required minLength={2} maxLength={160} /></label>
      <label htmlFor={`${uid}e`}>Their official email address<input id={`${uid}e`} className="fin" name="email" type="email" required maxLength={254} autoComplete="off" /></label>
      <label htmlFor={`${uid}r`}>Reference they can find it by (optional)<input id={`${uid}r`} className="fin" name="reference" maxLength={120} placeholder="Account ending 1234, UDIN, employee number" /></label>
      <label className="pcheck wide"><input type="checkbox" name="consent" required /> <span>{forClient ? 'I agree that The Global Pass shows this document to its issuer to confirm it is genuine.' : 'The client has agreed that this document is shown to its issuer.'}</span></label>
      {error ? <p className="tag bad wide" role="alert" style={{ maxWidth: 'none', whiteSpace: 'normal' }}>{error}</p> : null}
      <div className="wide" style={{ display: 'flex', gap: 8 }}>
        <button className="btn sm" type="submit" disabled={busy} aria-busy={busy}>{busy ? 'Saving…' : 'Request confirmation'}</button>
        <button className="btn ghost sm" type="button" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}

/** Prints the verification report. The print style sheet hides the menus and the forms. */
export function PrintButton() {
  return <button className="btn ghost sm" type="button" onClick={() => window.print()}>Print report</button>;
}

/** Attaches the file that backs a verdict: the issuer's reply or a screenshot of the official check. */
export function EvidenceUpload({ caseId, docKey, name, has }: { caseId: string; docKey: string; name: string; has: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onPick(file: File | undefined): Promise<void> {
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) { setError('The file is larger than 15 MB.'); return; }
    const body = new FormData();
    body.set('file', file);
    setBusy(true);
    setError(null);
    try {
      await call('PUT', `/cases/${caseId}/verification/${encodeURIComponent(docKey)}/evidence`, body);
      router.refresh();
    } catch (err) {
      setError(err instanceof RequestError ? err.message : 'Upload failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <label className="btn ghost sm" aria-busy={busy}>
        {busy ? 'Uploading…' : has ? 'Replace evidence' : 'Attach evidence'}
        <input className="sr" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={busy} onChange={(e) => void onPick(e.target.files?.[0])} aria-label={`${has ? 'Replace' : 'Attach'} evidence for ${name}`} />
      </label>
      {error ? <span className="tag bad" role="alert" style={{ maxWidth: 'none', whiteSpace: 'normal' }}>{error}</span> : null}
    </>
  );
}

/** Creates the QR code of the verification report. Whoever scans it reads the report without signing in. */
export function ShareReport({ caseId, replace }: { caseId: string; replace: boolean }) {
  const router = useRouter();
  const uid = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await call('POST', `/cases/${caseId}/verification/share`, { includeFiles: data.get('includeFiles') === 'on', consent: data.get('consent') === 'on', days: Number(data.get('days')) });
      router.refresh();
    } catch (err) {
      setError(err instanceof RequestError ? err.message : 'The code was not created. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="askform" onSubmit={onSubmit} aria-label="Create the QR code">
      <label className="pcheck wide"><input type="checkbox" name="includeFiles" defaultChecked /> <span>Let the person who scans open the documents and the evidence. Without this they read the report only.</span></label>
      <label htmlFor={`${uid}d`}>Valid for<select id={`${uid}d`} className="fin" name="days" defaultValue="90"><option value="7">7 days</option><option value="30">30 days</option><option value="90">90 days</option><option value="180">180 days</option></select></label>
      <label className="pcheck wide"><input type="checkbox" name="consent" required /> <span>The client has agreed that anyone holding this code can see the report{' '}and, if included, the documents.</span></label>
      {error ? <p className="tag bad wide" role="alert" style={{ maxWidth: 'none', whiteSpace: 'normal' }}>{error}</p> : null}
      <div className="wide"><button className="btn sm" type="submit" disabled={busy} aria-busy={busy}>{busy ? 'Creating…' : replace ? 'Create a new code (the old one stops working)' : 'Create QR code'}</button></div>
    </form>
  );
}
