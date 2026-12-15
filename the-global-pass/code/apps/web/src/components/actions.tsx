'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import { call, RequestError, session } from '@/lib/client';
import { Icon } from './icons';

export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  const pathname = usePathname();
  const active = pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link href={href} aria-current={active ? 'page' : undefined}>
      {children}
    </Link>
  );
}

export function LogoutButton() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="btn ghost sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await session('logout').catch(() => undefined);
        window.location.assign('/login');
      }}
    >
      Sign out
    </button>
  );
}

const VARIANT = { primary: 'btn amber', navy: 'btn', quiet: 'btn ghost', danger: 'btn danger', onnavy: 'btn onnavy' } as const;

interface ActionProps {
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
  label: string;
  /** Asks for a second click before a change that cannot be undone. */
  confirm?: string;
  variant?: keyof typeof VARIANT;
  small?: boolean;
  arrow?: boolean;
  /** Where to go afterwards; "{id}" is replaced by the id of the created record. Without it the current page reloads its data. */
  href?: string;
  disabled?: boolean;
}

/** One API call behind one button, with a busy state, an inline error and an optional second-click confirmation. */
export function ActionButton({ method, path, body, label, confirm, variant = 'quiet', small, arrow, href, disabled }: ActionProps) {
  const router = useRouter();
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<RequestError | null>(null);
  const [pending, startTransition] = useTransition();

  async function run(): Promise<void> {
    if (confirm && !armed) {
      setArmed(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await call<{ id?: string } | undefined>(method, path, body);
      setArmed(false);
      startTransition(() => (href ? router.push(href.replace('{id}', result?.id ?? '')) : router.refresh()));
    } catch (err) {
      setError(err instanceof RequestError ? err : new RequestError(0, 'Something went wrong. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span style={{ display: 'inline-grid', gap: 8 }}>
      <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" className={`${VARIANT[variant]}${small ? ' sm' : ''}`} disabled={disabled || busy || pending} onClick={run}>
          {busy || pending ? 'Working…' : armed ? (confirm ?? label) : label}
          {arrow && !busy && !pending ? <Icon name="arrow" size={small ? 16 : 18} /> : null}
        </button>
        {armed && !busy ? (
          <button type="button" className={`${variant === 'onnavy' || variant === 'primary' ? 'btn onnavy' : 'btn ghost'}${small ? ' sm' : ''}`} onClick={() => setArmed(false)}>
            Cancel
          </button>
        ) : null}
      </span>
      {error ? <ErrorNote error={error} /> : null}
    </span>
  );
}

export function ErrorNote({ error }: { error: RequestError }) {
  return (
    <div className="note error" role="alert">
      {error.message}
      {error.details.length ? (
        <ul>
          {error.details.slice(0, 12).map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Marks the messages of a case as read once, when the tab is opened. The "Unread" badges stay for this visit. */
export function MarkRead({ caseId, unread }: { caseId: string; unread: number }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current || unread === 0) return;
    done.current = true;
    void call('POST', `/cases/${caseId}/messages/read`).catch(() => undefined);
  }, [caseId, unread]);
  return null;
}
