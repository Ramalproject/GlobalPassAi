'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { call, RequestError } from '@/lib/client';
import { ErrorNote } from './actions';
import { Icon } from './icons';

/** Only a real web address is followed: the gateway's hosted page (https) or, in test mode, this app itself. */
function safeDestination(url: string): string | null {
  try {
    const u = new URL(url, window.location.origin);
    return u.protocol === 'https:' || u.origin === window.location.origin ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Starts a payment and sends the browser to the payment provider's page. Card details are never typed into this app. */
export function PayButton({ caseId, label, small, navy, disabled }: { caseId: string; label: string; small?: boolean; navy?: boolean; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<RequestError | null>(null);

  async function pay(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const { url } = await call<{ url: string }>('POST', `/cases/${caseId}/payment/checkout`);
      const destination = safeDestination(url);
      if (!destination) throw new RequestError(0, 'The payment page could not be opened. Try again.');
      window.location.assign(destination);
    } catch (err) {
      setError(err instanceof RequestError ? err : new RequestError(0, 'Something went wrong. Try again.'));
      setBusy(false);
    }
  }

  return (
    <span style={{ display: 'inline-grid', gap: 8 }}>
      <button type="button" className={`btn ${navy ? '' : 'amber'}${small ? ' sm' : ''}`} disabled={busy || disabled} onClick={pay}>
        {busy ? 'Opening payment…' : label}
        {busy ? null : <Icon name="arrow" size={small ? 16 : 18} />}
      </button>
      {error ? <ErrorNote error={error} /> : null}
    </span>
  );
}

/** Shown when the client comes back from the payment page: checks the payment once, then reloads the case. */
export function PaymentReturn({ caseId, cancelled }: { caseId: string; cancelled: boolean }) {
  const router = useRouter();
  const done = useRef(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (done.current) return;
    done.current = true;
    if (cancelled) return;
    call<{ status: string }>('POST', `/cases/${caseId}/payment/confirm`)
      .then((state) => {
        if (state.status === 'paid') router.replace(`/cases/${caseId}`);
        else setFailed(true);
      })
      .catch(() => setFailed(true));
  }, [caseId, cancelled, router]);

  if (cancelled) return <div className="note warn" role="status">The payment was cancelled. Nothing was charged.</div>;
  if (failed) return <div className="note warn" role="status">The payment is not confirmed yet. If you paid, it appears here within a few minutes. Reload this page to check.</div>;
  return <div className="note" role="status">Checking your payment…</div>;
}
