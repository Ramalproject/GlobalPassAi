export type Role = 'superadmin' | 'admin' | 'lawyer' | 'client' | 'agent';
export const ROLE_LABEL: Record<Role, string> = { superadmin: 'Super admin', admin: 'Admin', lawyer: 'Lawyer', client: 'Student', agent: 'Agent' };
export type CaseStatus = 'draft' | 'in_review' | 'changes_requested' | 'filed';

export interface Me {
  user: { id: string; name: string; email: string; role: Role; phone: string | null; nationality: string | null; company: string | null };
  tenant: { id: string; name: string; slug: string };
  lawyer: { id: string; countryId: string; practiceAreas: string[] } | null;
}

export interface AgentRole { index: number; name: string; short: string; regulator: string; idLabel: string; scope: string; tier: string }
export interface Country {
  id: string; name: string; authority: string; processingUrl: string | null; services: number;
  categories: { id: string; base: string; name: string }[];
  agents: { rule: string; register: string | null; appointmentForm: string | null; appointmentText: string | null; duties: Rule[]; roles: AgentRole[] };
}
export interface ServiceSummary { id: string; countryId: string; name: string; who: string; base: string; categories: string[]; requiredDocuments: number; clientForms: number; employerLed?: boolean }
export interface Rule { title: string; detail: string; figure: string }
export interface ComplianceGroup { id: string; name: string; rules: Rule[] }
export interface FormIndexItem { code: string; title: string; authority: string; officialUrl: string | null; filledBy: string; services: number }
export interface Compliance { group: string; rules: Rule[] }
/** Fees of a service. Amounts are in minor units (cents). */
export interface Fee { serviceId: string; currency: string; government: number; processing: number; agentProcessing: number | null; total: number; source: 'agency' | 'catalogue' | 'none'; note: string | null; catalogueGovernment: number | null; catalogueCurrency: string | null }
export interface CasePayment {
  required: boolean; currency: string; government: number; processing: number; total: number; note: string | null;
  status: 'none' | 'due' | 'paid'; paidAt: string | null; paidVia: string | null; canPay: boolean; testMode: boolean;
}
export interface ServiceDetail {
  id: string; name: string; who: string; base: string; employerLed: boolean;
  country: { id: string; name: string; authority: string };
  documents: { key: string; required: boolean; name: string; note?: string }[];
  forms: { code: string; title: string; authority: string; officialUrl: string | null; filledBy: string }[];
  compliance: Compliance | null;
}

export interface CaseListItem {
  id: string; status: CaseStatus; serviceId: string; serviceName: string; countryId: string; externalRef: string | null;
  client: { id: string; name: string; email: string };
  lawyer: { id: string; name: string } | null;
  createdAt: string; submittedAt: string | null; filedAt: string | null; updatedAt: string;
}
export interface Page<T> { items: T[]; page: number; pageSize: number; total: number }

export interface FormState { need: number; done: number; toCheck: number; filled: boolean; saved: boolean; skipped: boolean; complete: boolean }
export interface CaseForm extends FormState { code: string; title: string; authority: string; officialUrl: string | null; filledBy: string; online: boolean }
export interface CaseDocument { key: string; required: boolean; name: string; note?: string; file: { id: string; fileName: string; mime: string; size: number; uploadedAt: string } | null; read: DocumentRead; check: DocumentCheckView }
/** What reading the uploaded file gave. fills: form fields this kind of document can supply (0 when reading is off). found: values read from this file. */
export type CheckStatus = 'none' | 'pending' | 'verified' | 'rejected';
export interface IssuerRequest { id: string; kind: string; issuerName: string; status: 'draft' | 'sent' | 'confirmed' | 'denied' | 'expired'; sentAt: string | null; respondedAt: string | null }
/** Verification of one uploaded file. note says why it was rejected. */
export interface DocumentCheckView { status: CheckStatus; note: string | null; at: string | null; canAsk: boolean; requests: IssuerRequest[] }
export interface VerifyReport {
  caseId: string; client: string; service: string; country: string; enforced: boolean; canVerify: boolean;
  /** The active QR link, if any. */
  share: { url: string; includeFiles: boolean; expiresAt: string; views: number; lastViewedAt: string | null } | null;
  summary: { uploaded: number; verified: number; pending: number; rejected: number; complete: boolean };
  items: {
    key: string; name: string; required: boolean; status: CheckStatus; note: string | null; method: string | null; reference: string | null; by: string | null; at: string | null; canAsk: boolean;
    file: { fileName: string; size: number; sha256: string; uploadedAt: string };
    evidence: { fileName: string; size: number } | null;
    how: { id: string; title: string; how: string; url?: string };
    auto: { id: string; label: string; pass: boolean; detail: string }[];
    requests: (IssuerRequest & { issuerEmail: string; reference: string | null; trusted: boolean; responder: string | null; responderNote: string | null })[];
  }[];
}
/** What the QR code of a verification report shows, without signing in. */
export interface SharedReport {
  agency: string; client: string; service: string; country: string; includeFiles: boolean; expiresAt: string; generatedAt: string;
  summary: { uploaded: number; verified: number; pending: number; rejected: number; complete: boolean };
  items: {
    key: string; name: string; required: boolean; status: CheckStatus; method: string; by: string | null; at: string | null; reference: string | null; note: string | null; hasEvidence: boolean;
    file: { fileName: string; size: number; sha256: string; uploadedAt: string };
    auto: { id: string; label: string; pass: boolean; detail: string }[];
    answers: { issuer: string; status: 'confirmed' | 'denied'; responder: string | null; at: string | null }[];
  }[];
}
export interface VerifyQueueItem { caseId: string; client: string; service: string; countryId: string; uploaded: number; pending: number; rejected: number; updatedAt: string }
export interface IssuerRow { id: string; kind: string; name: string; email: string }
export interface DocumentRead { status: 'none' | 'reading' | 'done' | 'failed'; fills: number; found: number; note: string | null; at: string | null }
export interface LawyerInfo { id: string; name: string; email: string; role: string; idLabel: string; licenceNumber: string | null; practiceAreas: string[] }
export interface Step { title: string; who: string; done: boolean; current: boolean }

export interface CaseView {
  id: string; status: CaseStatus; externalRef: string | null;
  service: { id: string; name: string; who: string; base: string };
  country: { id: string; name: string; authority: string; processingUrl: string | null };
  client: { id: string; name: string; email: string };
  lawyer: LawyerInfo | null; lawyerAssigned: boolean;
  documents: CaseDocument[];
  reading: { enabled: boolean; testMode: boolean };
  verification: { required: boolean; unverified: string[]; verified: number; pending: number; rejected: number };
  progress: { have: number; total: number; percent: number; missing: string[] };
  forms: CaseForm[];
  consent: { signedName: string; signedAt: string; terms: string[] } | null;
  consentTerms: string[];
  ready: boolean;
  payment: CasePayment;
  steps: Step[];
  compliance: Compliance | null;
  unreadMessages: number;
  createdAt: string; submittedAt: string | null; filedAt: string | null; updatedAt: string;
}

export interface FormField { key: string; label: string; type: string; required: boolean; options: string[] | null; value: string; confirmed: boolean; source: string | null }
export interface FormView {
  code: string; title: string; authority: string; officialUrl: string | null; online: boolean; appointment: boolean; countryId: string; locked: boolean;
  status: FormState; previous: string | null; next: string | null;
  sections: { id: string; title: string; fields: FormField[] }[];
}

export interface Message {
  id: string; kind: 'question' | 'consent'; from: 'client' | 'lawyer'; authorName: string; title: string | null; text: string;
  status: 'open' | 'answered' | 'given' | 'declined'; reply: string | null; signedName: string | null;
  createdAt: string; repliedAt: string | null; mine: boolean; unread: boolean; readByOtherSide: boolean | null; canRespond: boolean;
}
export interface TimelineEvent { id: string; key: string; text: string; at: string }

export interface ChatLine { id: string; sender: 'client' | 'assistant' | 'team'; author: string | null; text: string; links: { label: string; href: string }[]; chips: string[]; at: string }
export type ChatStatus = 'assistant' | 'waiting' | 'answered' | 'closed';
/** What the client's chat panel shows. */
export interface Chat { id: string | null; status: ChatStatus; greeting: string; chips: string[]; messages: ChatLine[] }
export interface ConversationSummary {
  id: string; status: ChatStatus; service: { id: string; name: string; country: string } | null; lastMessageAt: string;
  client: { id: string; name: string; email: string; phone: string | null }; preview: string;
}
export interface Conversation extends Omit<ConversationSummary, 'preview'> { messages: ChatLine[] }
export interface UserRow { id: string; name: string; email: string; phone: string | null; nationality: string | null; company: string | null; agentId: string | null; role: Role; status: 'active' | 'disabled'; sso: boolean; lastLoginAt: string | null; createdAt: string }
/** An agent as the super admin sees them: account, company, their students and how those students' applications stand. */
export interface AgentRow extends UserRow {
  approved: boolean;
  students: { id: string; name: string; email: string; phone: string | null; nationality: string | null; cases: number }[];
  cases: { total: number; draft: number; inReview: number; filed: number };
}
export interface LawyerRow { phone: string | null; status: 'active' | 'disabled'; lastLoginAt: string | null; cases: { inReview: number; changesRequested: number; filed: number }; id: string; userId: string; name: string; email: string; countryId: string; roleIndex: number; role: string; idLabel: string; licenceNumber: string | null; practiceAreas: string[]; active: boolean }
export interface ApiKeyRow { id: string; name: string; prefix: string; scopes: string[]; expiresAt: string | null; revokedAt: string | null; lastUsedAt: string | null; createdAt: string }
export interface OAuthClientRow { id: string; name: string; clientId: string; scopes: string[]; revokedAt: string | null; lastUsedAt: string | null; createdAt: string }
export interface TenantView { id: string; name: string; slug: string; sso: { issuer: string; clientId: string; allowedDomains: string[]; defaultRole: Role; enabled: boolean } | null }

export const STATUS_LABEL: Record<CaseStatus, string> = { draft: 'In progress', in_review: 'With lawyer', changes_requested: 'Changes requested', filed: 'Filed' };
export const SCOPES = ['catalog:read', 'clients:write', 'cases:read', 'cases:write', 'documents:read', 'documents:write', 'messages:read', 'messages:write'] as const;
export const isStaffRole = (role: Role): boolean => role === 'superadmin' || role === 'admin';

/** A student's profile: general details entered once and used by every application form. */
export interface ProfileField { key: string; label: string; type: string; options: string[] | null; value: string; confirmed: boolean; source: string | null }
export interface Profile {
  account: { id: string; name: string; email: string; phone: string | null; nationality: string | null };
  progress: { filled: number; total: number; percent: number };
  sections: { id: string; title: string; fields: ProfileField[] }[];
}
