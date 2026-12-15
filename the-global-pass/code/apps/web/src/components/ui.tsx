import Link from 'next/link';
import type { ReactNode } from 'react';
import { STATUS_LABEL, type CaseStatus, type Rule } from '@/lib/types';
import { Icon } from './icons';

const TONE: Record<CaseStatus, string> = { draft: 'warn', in_review: 'ok', changes_requested: 'warn', filed: 'ok' };

export function StatusBadge({ status }: { status: CaseStatus }) {
  return <span className={`tag ${TONE[status]}`}>{STATUS_LABEL[status]}</span>;
}

export function PageHead({ title, lead, back, children }: { title: string; lead?: ReactNode; back?: { href: string; label: string }; children?: ReactNode }) {
  return (
    <>
      {back ? (
        <Link className="link" href={back.href}>
          <Icon name="back" size={16} /> {back.label}
        </Link>
      ) : null}
      <div className="row">
        <header>
          <h1>{title}</h1>
          {lead ? <p className="muted">{lead}</p> : null}
        </header>
        {children ? <div className="actions" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>{children}</div> : null}
      </div>
    </>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <p className="muted">
        <strong style={{ color: 'var(--navy)' }}>{title}</strong>
        {children ? <><br />{children}</> : null}
      </p>
    </div>
  );
}

export function Kpi({ value, label, sub }: { value: ReactNode; label: string; sub: string }) {
  return (
    <div className="stat">
      <strong>{value}</strong>
      <span>{label}</span>
      <small>{sub}</small>
    </div>
  );
}

export function RuleCard({ rule }: { rule: Rule }) {
  return (
    <article className="svc rule">
      <div className="row">
        <span className="tile t-c"><Icon name="shield" /></span>
        <span className="fig">{rule.figure}</span>
      </div>
      <div>
        <h3>{rule.title}</h3>
        <p className="who">{rule.detail}</p>
      </div>
    </article>
  );
}

/** The amber "what happens next" banner, with one optional action on the right. */
export function Next({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="next">
      <Icon name="spark" size={18} />
      <span style={{ flex: 1 }}>{children}</span>
      {action}
    </div>
  );
}

/** Formats an amount held in minor units, for example 18500 and "CAD" as "CA$185.00". */
export function money(minor: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).format(minor / 100);
  } catch {
    return `${currency} ${(minor / 100).toFixed(2)}`;
  }
}

const DATE = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
const DATE_TIME = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });

/** Dates are formatted in UTC so the server and the browser always print the same text. */
export const formatDate = (value: string | null | undefined): string => (value ? DATE.format(new Date(value)) : '—');
export const formatDateTime = (value: string | null | undefined): string => (value ? `${DATE_TIME.format(new Date(value))} UTC` : '—');
export const formatSize = (bytes: number): string => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
