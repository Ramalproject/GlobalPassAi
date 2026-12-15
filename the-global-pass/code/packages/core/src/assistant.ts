import { catalog, getCountry, getService } from './catalog';
import type { CaseStatus, Service } from './types';
import { serviceFor } from './workflow';

/**
 * The portal assistant. It answers only from the portal's own data: the service catalogue, our fees
 * and the client's own applications. It is a set of rules, not a language model, so it cannot invent an answer:
 * when nothing fits it says so and offers our team.
 */

export interface AssistantFee { currency: string; government: number; processing: number; total: number }
export interface AssistantContext {
  /** ISO code of the client's nationality, if known. */
  nationality?: string | null;
  /** The service the conversation was last about, so "what does it cost?" has something to refer to. */
  serviceId?: string | null;
  cases: { id: string; serviceId: string; status: CaseStatus }[];
  /** Fees by service id, in minor units. */
  fees: Record<string, AssistantFee | undefined>;
}
export interface AssistantLink { label: string; href: string }
export interface AssistantReply {
  text: string;
  links: AssistantLink[];
  /** Suggested next messages. */
  chips: string[];
  /** The service this reply is about, to remember for the next message. */
  serviceId: string | null;
  /** True when the conversation should go to our team. */
  handover: boolean;
}

export const ASSISTANT_GREETING = 'Hi, I am the portal assistant. I can help you find a visa service, list its documents and fees, or tell you where your application is. I do not give legal advice.';
export const ASSISTANT_CHIPS = ['Which visa fits me?', 'What documents do I need?', 'What are the fees?', 'Where is my application?', 'Talk to the team'];

const COUNTRY_WORDS: Record<string, string[]> = {
  CA: ['canada', 'canadian'], US: ['usa', 'america', 'american', 'united states', 'u.s.'], GB: ['uk', 'britain', 'british', 'england', 'united kingdom', 'london'],
  AU: ['australia', 'australian'], DE: ['germany', 'german', 'schengen'], AE: ['uae', 'dubai', 'emirates', 'abu dhabi'],
};
/** Everyday words mapped to the words the catalogue uses. */
const SYNONYMS: Record<string, string[]> = {
  tourist: ['visit', 'visitor', 'tourist'], tourism: ['visit', 'visitor'], travel: ['visit', 'visitor'], holiday: ['visit', 'holiday'], trip: ['visit', 'visitor'],
  student: ['study', 'student'], university: ['study', 'student'], college: ['study', 'student'], masters: ['study', 'student'], degree: ['study', 'student'],
  job: ['work'], working: ['work'], employment: ['work'], employer: ['work'], career: ['work'],
  spouse: ['spous', 'partner', 'family'], wife: ['spous', 'partner', 'family'], husband: ['spous', 'partner', 'family'], married: ['spous', 'partner'], parents: ['parent', 'family', 'super visa'], child: ['child', 'family'],
  pr: ['permanent', 'settle', 'live'], permanent: ['permanent', 'settle', 'live'], settle: ['settle', 'permanent'], citizenship: ['citizen'],
  graduation: ['graduate'], graduated: ['graduate'], graduate: ['graduate'],
  refused: ['refus'], refusal: ['refus'], rejected: ['refus'], appeal: ['appeal', 'review'],
};
const STOP = new Set(['the', 'and', 'for', 'with', 'what', 'which', 'want', 'need', 'visa', 'visas', 'permit', 'how', 'can', 'get', 'from', 'that', 'this', 'are', 'you', 'about', 'tell', 'have', 'does', 'much', 'many', 'please', 'apply', 'application', 'would', 'like', 'will', 'there', 'any', 'into', 'going', 'documents', 'document', 'fees', 'fee', 'cost', 'required', 'requirements']);
const STATUS_TEXT: Record<CaseStatus, string> = {
  draft: 'is being prepared: finish the documents, forms and consent, then submit it',
  in_review: 'is with the lawyer for legal review',
  changes_requested: 'was sent back to you for changes',
  filed: 'has been filed with the authority',
};

const money = (minor: number, currency: string): string => `${currency} ${(minor / 100).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const serviceHref = (s: Service): string => `/services/${encodeURIComponent(s.id)}`;
const label = (s: Service): string => `${getCountry(s.countryId)?.name ?? s.countryId}: ${s.name}`;
const has = (text: string, pattern: RegExp): boolean => pattern.test(text);

/** The destination country named in a message, if any. */
export function findCountry(input: string): string | null {
  const text = ` ${input.toLowerCase().replace(/[^a-z0-9. ]+/g, ' ')} `;
  return Object.entries(COUNTRY_WORDS).find(([, words]) => words.some((w) => text.includes(` ${w} `)))?.[0] ?? null;
}

/** Services that fit the words typed, best first. Empty when nothing in the message points at a service. */
export function findServices(input: string, limit = 3, onePerCountry = false): Service[] {
  const lower = input.toLowerCase();
  const country = findCountry(input);
  const countryWords = Object.values(COUNTRY_WORDS).flat();
  // Plain words, plus codes such as "h-1b", "f-1" or "485" kept whole.
  const plain = lower.split(/[^a-z0-9]+/).filter((w) => (w.length > 2 || w in SYNONYMS) && !STOP.has(w) && !countryWords.includes(w));
  const codes = lower.split(/[^a-z0-9-]+/).filter((w) => /^[a-z]{1,2}-?\d[a-z0-9]*$/.test(w) || /^\d{3}$/.test(w));
  const terms = [...new Set([...plain.flatMap((w) => SYNONYMS[w] ?? [w]), ...codes])];
  if (!terms.length) return [];
  const ranked = catalog.services
    .filter((s) => !country || s.countryId === country)
    .map((s) => {
      const name = s.name.toLowerCase();
      const rest = `${s.who} ${s.base} ${s.categories.join(' ')}`.toLowerCase();
      // A word in the service name counts for more than one in its description.
      const score = terms.reduce((n, t) => n + (name.includes(t) ? 3 : rest.includes(t) ? 1 : 0), 0);
      return [score, s] as const;
    })
    .filter(([score]) => score > 0)
    .sort((a, b) => b[0] - a[0]);
  if (!onePerCountry) return ranked.slice(0, limit).map(([, s]) => s);
  const seen = new Set<string>();
  return ranked.filter(([, s]) => !seen.has(s.countryId) && !!seen.add(s.countryId)).slice(0, limit).map(([, s]) => s);
}

function feeText(s: Service, fee: AssistantFee | undefined): string {
  if (!fee || fee.total === 0) return `No fee is set for ${s.name} yet. Our team can confirm the cost.`;
  const parts = [fee.government ? `government fee ${money(fee.government, fee.currency)}` : '', fee.processing ? `processing fee ${money(fee.processing, fee.currency)}` : ''].filter(Boolean).join(' plus ');
  return `${s.name} costs ${money(fee.total, fee.currency)} in total (${parts}). You pay it in the portal before you submit. It covers the main applicant; family members, biometrics and surcharges can add to it.`;
}

function documentsText(s: Service, nationality: string | null | undefined): string {
  const mine = serviceFor(s, nationality);
  const names = mine.required.map((k) => catalog.documents[k]?.name ?? k);
  const shown = names.slice(0, 10).map((n, i) => `${i + 1}. ${n}`).join('\n');
  const more = names.length > 10 ? `\nand ${names.length - 10} more.` : '';
  const extra = mine.optional.length ? `\n${mine.optional.length} more may apply to your situation.` : '';
  return `${s.name} needs ${names.length} required document${names.length === 1 ? '' : 's'}:\n${shown}${more}${extra}`;
}

/** One reply to one message. Pure: the caller supplies everything it may use. */
export function assistantReply(input: string, ctx: AssistantContext): AssistantReply {
  const text = input.toLowerCase().trim();
  const country = findCountry(input);
  // With no country named, the same kind of visa exists in several countries: offer the best one of each.
  const spread = country ? [] : findServices(input, 6, true);
  const unsure = spread.length > 1;
  const found = unsure ? [] : findServices(input);
  const remembered = ctx.serviceId ? getService(ctx.serviceId) : undefined;
  const service = found[0] ?? remembered;
  const reply = (body: string, extra: Partial<AssistantReply> = {}): AssistantReply => ({ text: body, links: [], chips: [], serviceId: service?.id ?? null, handover: false, ...extra });
  const followUps = ['What documents do I need?', 'What are the fees?', 'Talk to the team'];

  if (has(text, /\b(human|person|someone|agent|advisor|adviser|counsell?or|team|staff|call me|call back|speak|talk to)\b/)) {
    return reply('I am passing you to our team. Write your question below and add your phone number if you would like a call back. They reply here.', { handover: true });
  }
  if (has(text, /\b(status|track|progress|update on|where is|where's|my (case|application|file)|what(?:'s| is) happening)\b/)) {
    if (!ctx.cases.length) return reply('You have not started an application yet. Tell me where you want to go and why, and I will find the right service.', { chips: ['Study in Canada', 'Visit the UK', 'Work in Australia'], serviceId: null });
    const lines = ctx.cases.map((c) => { const s = getService(c.serviceId); return `${s ? s.name : c.serviceId} ${STATUS_TEXT[c.status]}.`; });
    return reply(lines.join('\n'), { links: ctx.cases.slice(0, 4).map((c) => ({ label: `Open: ${getService(c.serviceId)?.name ?? c.serviceId}`, href: `/cases/${c.id}` })), chips: ['Talk to the team'], serviceId: null });
  }
  if (has(text, /\b(how (do|can|to) (i )?pay|payment method|pay online|card|upi|net ?banking)\b/)) {
    return reply('You pay inside the portal. Once your documents, forms and consent are complete, the application page shows a Pay button with the total. After the payment you can submit the application.', { chips: ['What are the fees?', 'Where is my application?'] });
  }
  const asksFee = has(text, /\b(fee|fees|cost|costs|price|charge|charges|how much|expensive)\b/);
  const asksDocs = has(text, /\b(document|documents|checklist|papers|paperwork|requirements?|what do i need|need to (upload|submit|provide))\b/);
  if ((asksFee || asksDocs) && !service) {
    return reply(`Which service do you mean? Tell me the country and the purpose, for example "student visa for Canada".`, { chips: ['Study in Canada', 'Visit the UK', 'Work in Australia'] });
  }
  if (asksFee && service) {
    return reply(feeText(service, ctx.fees[service.id]), { links: [{ label: `Open: ${service.name}`, href: serviceHref(service) }], chips: ['What documents do I need?', 'How do I pay?', 'Talk to the team'] });
  }
  if (asksDocs && service) {
    return reply(documentsText(service, ctx.nationality), { links: [{ label: `Open the full checklist`, href: serviceHref(service) }], chips: ['What are the fees?', 'Talk to the team'] });
  }
  if (unsure) {
    return reply('Which country are you going to? Here is the closest service in each.', { links: spread.map((s) => ({ label: label(s), href: serviceHref(s) })), chips: ['Talk to the team'], serviceId: remembered?.id ?? null });
  }
  if (found.length) {
    const first = found[0]!;
    return reply(found.length === 1 ? `This fits best: ${label(first)}. ${first.who}` : `These fit best. The first is ${label(first)}: ${first.who}`, { links: found.map((s) => ({ label: label(s), href: serviceHref(s) })), chips: followUps, serviceId: first.id });
  }
  if (has(text, /^(hi|hello|hey|namaste|good (morning|afternoon|evening))\b/)) return reply(ASSISTANT_GREETING, { chips: ASSISTANT_CHIPS, serviceId: remembered?.id ?? null });
  if (has(text, /\b(thanks|thank you|thx|great|perfect)\b/)) return reply('You are welcome. Ask me anything else, or talk to the team.', { chips: ['Where is my application?', 'Talk to the team'] });
  if (has(text, /\b(which|what|best|fit|suggest|recommend|eligib|qualify|should i)\b/)) {
    return reply('Tell me two things and I will find the service: the country, and why you are going (study, work, visit, join family or settle).', { chips: ['Study in Canada', 'Visit the UK', 'Work in Australia', 'Talk to the team'] });
  }
  return reply('I could not find an answer to that in the portal. I can help with services, their documents and fees, and your application status. Or I can pass you to our team.', { chips: ['Talk to the team', 'Which visa fits me?'] });
}
