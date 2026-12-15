import { catalog } from './catalog';
import type { CaseStatus, LawyerLike, Service } from './types';

/** Practice area a service falls under, used to route a case to a lawyer. */
export function practiceOf(service: Service): string {
  return (catalog.practice.find((p) => p.bases.includes(service.base)) ?? catalog.practice[catalog.practice.length - 1]!).id;
}

/**
 * Picks the lawyer for a case. Only lawyers registered for the service's own country are eligible:
 * first one who covers the practice area, otherwise any other lawyer of that country. Never another country.
 */
export function pickLawyer<T extends LawyerLike>(lawyers: readonly T[], service: Service): T | null {
  const local = lawyers.filter((l) => l.countryId === service.countryId && l.active !== false);
  const area = practiceOf(service);
  return local.find((l) => l.practiceAreas.includes(area)) ?? local[0] ?? null;
}

export function documentProgress(service: Service, uploadedKeys: Iterable<string>) {
  const have = new Set(uploadedKeys);
  const missing = service.required.filter((k) => !have.has(k));
  const total = service.required.length;
  return { have: total - missing.length, total, missing, percent: total ? Math.round(((total - missing.length) / total) * 100) : 100 };
}

/** The four statements a client signs before a case can be submitted. Baseline wording; needs legal approval. */
export function consentTerms(lawyer: { name: string; role: string; licenceNumber?: string | null } | null): string[] {
  return [
    'The information and documents I have given are true and complete.',
    'The agency may store and process my documents and personal data to prepare this application.',
    lawyer
      ? `I authorise ${lawyer.name} (${lawyer.role}${lawyer.licenceNumber ? ' ' + lawyer.licenceNumber : ''}) to represent me, and my documents and data may be shared with them.`
      : 'I am applying without a representative and will submit the application myself.',
    'The government authority makes the decision and no outcome is guaranteed.',
  ];
}

export interface ReadinessInput { documentsMissing: number; formsIncomplete: number; consentSigned: boolean }
export const isReady = (r: ReadinessInput): boolean => r.documentsMissing === 0 && r.formsIncomplete === 0 && r.consentSigned;

/** Allowed status changes. Anything not listed here is rejected by the API. */
const TRANSITIONS: Record<CaseStatus, readonly CaseStatus[]> = {
  draft: ['in_review'],
  changes_requested: ['in_review'],
  in_review: ['changes_requested', 'filed'],
  filed: [],
};
export const canTransition = (from: CaseStatus, to: CaseStatus): boolean => TRANSITIONS[from].includes(to);

export interface StepInput {
  service: Service; status: CaseStatus; documentsMissing: number; formsIncomplete: number; consentSigned: boolean; lawyerName: string | null;
}
export interface Step { title: string; who: string; done: boolean; current: boolean }

/** The fixed step list shown on a case timeline. A step counts only once every earlier step is complete. */
export function caseSteps(input: StepInput): Step[] {
  const { service, status } = input;
  const authority = catalog.countries.find((c) => c.id === service.countryId)?.authority ?? 'the authority';
  const sent = status === 'in_review' || status === 'filed';
  const who = input.lawyerName ?? 'Representative';
  const raw: [string, string, boolean][] = [
    ['Start the application', 'You', true],
    ['Upload the required documents', 'You', sent || input.documentsMissing === 0],
    ['Complete the application forms', 'You', sent || input.formsIncomplete === 0],
    ['Sign the consent', 'You', sent || input.consentSigned],
    ['Legal review', who, status === 'filed'],
    [`Filed with ${authority}`, who, status === 'filed'],
  ];
  if (!['assess', 'requests', 'refusal', 'delay'].includes(service.base)) raw.push([`Biometrics and medical exam, if ${authority} asks`, authority, false]);
  raw.push([`Decision by ${authority}`, authority, false], ['After the decision', 'You', false]);
  let open = true;
  const steps = raw.map(([title, by, ok]) => {
    const done = open && ok;
    if (!done) open = false;
    return { title, who: by, done, current: false };
  });
  const first = steps.find((s) => !s.done);
  if (first) first.current = true;
  return steps;
}

/**
 * The service as it applies to one person: documents meant for other nationalities are left out.
 * With no nationality on file nothing is hidden, so nothing is missed.
 */
export function serviceFor(service: Service, nationality: string | null | undefined): Service {
  if (!nationality) return service;
  const keep = (key: string): boolean => { const only = catalog.documents[key]?.nationalities; return !only || only.includes(nationality); };
  return { ...service, required: service.required.filter(keep), optional: service.optional.filter(keep) };
}
