import type { CaseStatus, CaseView, TimelineEvent } from './types';

export const STAGES = ['Checklist', 'Legal review', 'Filed', 'Decision'] as const;
/** Index of the current stage in STAGES. */
export const stageIndex = (status: CaseStatus): number => (status === 'filed' ? 2 : status === 'in_review' ? 1 : 0);

export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
export const span = (ms: number): string => {
  const d = Math.round(ms / 864e5);
  return d < 1 ? 'under a day' : plural(d, 'day');
};
const SHORT = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });
export const shortDate = (value: string | number): string => SHORT.format(new Date(value));

/** Status tag of a case: [label, tone]. */
export function statusTag(c: Pick<CaseView, 'status' | 'progress'>): [string, '' | 'ok' | 'warn'] {
  if (c.status === 'filed') return ['Filed', 'ok'];
  if (c.status === 'in_review') return ['In legal review', 'ok'];
  if (c.status === 'changes_requested') return ['Changes requested', 'warn'];
  return [`${c.progress.have} of ${c.progress.total} documents`, 'warn'];
}

export const clientForms = (c: CaseView) => c.forms.filter((f) => f.filledBy === 'client');
export const formsLeft = (c: CaseView) => clientForms(c).filter((f) => !f.complete);

/** What still holds a case back, in words: "2 documents, 1 form, consent". */
export function needs(c: CaseView): string[] {
  const left = formsLeft(c).length;
  return [c.progress.missing.length ? plural(c.progress.missing.length, 'document') : '', left ? plural(left, 'form') : '', c.consent ? '' : 'consent'].filter(Boolean);
}

/** Where the case is now: [place, detail]. */
export function whereNow(c: CaseView, forClient: boolean): [string, string] {
  if (c.status === 'filed') return [`With ${c.country.authority}`, `Filed${c.filedAt ? ` since ${shortDate(c.filedAt)}` : ''}. Waiting for the decision.`];
  if (c.status === 'in_review') return [`With ${c.lawyer?.name ?? (forClient ? 'your lawyer' : 'the lawyer')}`, `In legal review${c.submittedAt ? ` since ${shortDate(c.submittedAt)}` : ''}.`];
  if (c.status === 'changes_requested') return [forClient ? 'Back with you' : 'Back with the client', forClient ? 'Your lawyer asked for changes.' : 'Changes were requested.'];
  return [forClient ? 'With you' : 'With the client', c.ready ? 'Complete. Ready to submit.' : forClient ? 'Finish the documents, forms and consent.' : `Still needed: ${needs(c).join(', ')}.`];
}

/** Whose move it is. */
export function turn(c: CaseView): 'client' | 'lawyer' | 'authority' {
  if (c.status === 'filed') return 'authority';
  if (c.status === 'in_review') return 'lawyer';
  return 'client';
}

export type PhaseKey = 'checklist' | 'review' | 'authority';
export const PHASE: Record<PhaseKey, [string, string]> = { checklist: ['With you', 'p-a'], review: ['Legal review', 'p-b'], authority: ['With the authority', 'p-c'] };
const NEXT_PHASE: Record<string, PhaseKey> = { start: 'checklist', sent: 'review', assigned: 'review', changes: 'checklist', filed: 'authority' };

export interface Phase { phase: PhaseKey; start: number; end: number }
/** The case log cut into stretches by who held the case. Durations are measured from the log, never estimated. */
export function phases(events: TimelineEvent[], now: number): Phase[] {
  const out: Phase[] = [];
  for (const e of [...events].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    const phase = NEXT_PHASE[e.key];
    if (!phase) continue;
    const ts = Date.parse(e.at);
    const last = out[out.length - 1];
    if (last) last.end = ts;
    out.push({ phase, start: ts, end: now });
  }
  return out;
}

export const KEY_EVENTS: Record<string, [string, 'ok' | 'warn']> = {
  query: ['Reply needed', 'warn'], assigned: ['Lawyer assigned', 'ok'], sent: ['Sent to your lawyer', 'ok'], changes: ['Action needed', 'warn'], filed: ['Filed', 'ok'],
};

export const formHref = (caseId: string, code: string): string => `/cases/${caseId}/forms/${encodeURIComponent(code)}`;
export const fileHref = (caseId: string, key: string, inline = false): string => `/api/proxy/v1/cases/${caseId}/documents/${encodeURIComponent(key)}/file${inline ? '?inline=1' : ''}`;
