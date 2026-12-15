/**
 * Roles a signed-in person can hold. superadmin: the company's top account. admin: its staff. lawyer: files for one country.
 * client: a student. agent: a partner who brings students and works on their applications (B2B).
 */
export const ROLES = ['superadmin', 'admin', 'lawyer', 'client', 'agent'] as const;
export type Role = (typeof ROLES)[number];

/** Scopes granted to machine callers: API keys and OAuth2 clients of other CRMs. */
export const SCOPES = [
  'catalog:read',
  'clients:write',
  'cases:read',
  'cases:write',
  'documents:read',
  'documents:write',
  'messages:read',
  'messages:write',
] as const;
export type Scope = (typeof SCOPES)[number];

export const CASE_STATUSES = ['draft', 'in_review', 'changes_requested', 'filed'] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];

export const COUNTRY_IDS = ['CA', 'US', 'AU', 'GB', 'DE', 'AE'] as const;
export type CountryId = (typeof COUNTRY_IDS)[number];

export type FieldType = 'text' | 'date' | 'area' | 'yn' | 'check' | `sel:${string}`;
export type FilledBy = 'client' | 'employer' | 'sponsor' | 'doctor' | 'rep' | 'other' | 'auto';

export interface Category { id: string; base: string; name: string }
export interface Country { id: CountryId; name: string; authority: string; processingUrl: string | null; categories: Category[] }
/** Currencies a fee can be charged in. All have two decimal places, so amounts are stored in minor units. */
export const CURRENCIES = ['CAD', 'USD', 'AUD', 'GBP', 'EUR', 'AED', 'INR'] as const;
export type Currency = (typeof CURRENCIES)[number];
/** Default fee currency of each destination country. */
export const COUNTRY_CURRENCY: Record<CountryId, Currency> = { CA: 'CAD', US: 'USD', AU: 'AUD', GB: 'GBP', DE: 'EUR', AE: 'AED' };

export interface Service {
  id: string; countryId: CountryId; categories: string[]; base: string; name: string; who: string;
  employerLed: boolean; required: string[]; optional: string[]; forms: string[];
  /** Fee charged by the authority, in minor units (cents). Absent when the catalogue has no confirmed figure. */
  governmentFee?: { currency: Currency; amount: number; note?: string };
}
export interface DocumentType {
  name: string; note: string;
  /** Only asked from nationals of these countries (ISO codes). Absent: asked from everyone. */
  nationalities?: string[];
}
export interface FormMeta {
  title: string; authority: string; url: string | null; filledBy: FilledBy; sections: string[]; online: boolean; appointment: boolean;
}
export interface SectionField { key: string; label: string; type: FieldType; required: boolean }
export interface Section { title: string; scoped: boolean; fields: SectionField[] }
export interface AgentRole { index: number; name: string; short: string; regulator: string; idLabel: string; scope: string; tier: 'file' | 'limited' | 'none' }
export interface AgentRules { rule: string; register: string | null; appointmentForm: string | null; appointmentText: string | null; duties: string[]; roles: AgentRole[] }
export interface PracticeArea { id: string; name: string; bases: string[] }

/** One field of a resolved form. `scoped` answers belong to a single case, the rest to the person. */
export interface FormField extends SectionField { scoped: boolean }
export interface FormSection { id: string; title: string; fields: FormField[] }
export interface FormDefinition { code: string; filledBy: FilledBy; sections: FormSection[]; fields: FormField[] }

export interface Answer { value: string; confirmed: boolean; source?: string | null }
export type AnswerMap = Record<string, Answer | undefined>;

export interface FormStatus { need: number; done: number; toCheck: number; filled: boolean; saved: boolean; skipped: boolean; complete: boolean }

export interface LawyerLike { id: string; countryId: CountryId; practiceAreas: string[]; active?: boolean }
