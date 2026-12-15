import { catalog } from './catalog';
import { optionsOf, validateAnswer } from './forms';
import { nationalityName } from './nationalities';
import type { FormField } from './types';

/**
 * Reading documents: which form fields an uploaded document can supply, and the checks every value passes
 * before it reaches a form. The reading itself (OCR or a vision model) happens in the API; nothing here trusts it.
 */

let fieldIndex: Map<string, FormField> | undefined;
/** Every form field by key. A field counts as case-specific when a section that holds it is. */
function fieldsByKey(): Map<string, FormField> {
  if (fieldIndex) return fieldIndex;
  fieldIndex = new Map();
  for (const sec of Object.values(catalog.sections)) {
    for (const f of sec.fields) {
      const known = fieldIndex.get(f.key);
      fieldIndex.set(f.key, { ...f, scoped: sec.scoped || !!known?.scoped });
    }
  }
  return fieldIndex;
}

/** The form fields one checklist document can fill. Empty when the document carries nothing a form asks for. */
export function readableFields(docKey: string): FormField[] {
  const index = fieldsByKey();
  return (catalog.extract[docKey] ?? []).map((k) => index.get(k)).filter((f): f is FormField => !!f);
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const SEX: Record<string, string> = { f: 'F', female: 'F', m: 'M', male: 'M', x: 'X' };

/** Turns the date formats documents print (2031-04-09, 09/04/2031, 09 APR 2031, 9 April 2031) into YYYY-MM-DD. Day comes first in numeric dates. */
export function normaliseDate(input: string): string | null {
  const text = input.trim();
  let y = 0, m = 0, d = 0;
  let hit = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
  if (hit) [y, m, d] = [Number(hit[1]), Number(hit[2]), Number(hit[3])];
  else if ((hit = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(text))) [d, m, y] = [Number(hit[1]), Number(hit[2]), Number(hit[3])];
  else if ((hit = /^(\d{1,2})[ -/]?([A-Za-z]{3,9})[a-z]*\.?[ -/,]*(\d{4})$/.exec(text))) [d, m, y] = [Number(hit[1]), MONTHS.indexOf(hit[2]!.slice(0, 3).toLowerCase()) + 1, Number(hit[3])];
  else return null;
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return null; // 31 February and the like
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Keeps only values that are safe to put on a form: a known field of this document, plain text of sensible length,
 * a real date for date fields, one of the listed options for choice fields. Everything else is dropped.
 * The reader's output is untrusted: a document can contain any text, including text written to mislead a reader.
 */
export function cleanReading(docKey: string, raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const field of readableFields(docKey)) {
    const got = (raw as Record<string, unknown>)[field.key];
    if (typeof got !== 'string' && typeof got !== 'number') continue;
    // eslint-disable-next-line no-control-regex
    let value = String(got).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!value || value.length > 300 || /^(n\/?a|none|null|unknown|not (visible|stated|shown|available))$/i.test(value)) continue;
    if (field.type === 'date') {
      const date = normaliseDate(value);
      if (!date) continue;
      value = date;
    }
    const options = optionsOf(field);
    if (options) {
      const wanted = field.key === 'sex' ? (SEX[value.toLowerCase()] ?? value) : value;
      const match = options.find((o) => o.toLowerCase() === wanted.toLowerCase());
      if (!match) continue;
      value = match;
    }
    if (field.type === 'yn' || field.type === 'check') continue; // a declaration is the applicant's to make, never a reader's
    if (validateAnswer(field, value) === null) out[field.key] = value;
  }
  return out;
}

/** Answers the account already holds. They start unconfirmed, like values read from a document. */
export function accountAnswers(user: { email?: string | null; phone?: string | null; nationality?: string | null }): Record<string, string> {
  const out: Record<string, string> = {};
  if (user.email) out.email = user.email;
  if (user.phone) { out.phone = user.phone; out.phone1 = user.phone; }
  const country = user.nationality ? nationalityName(user.nationality) : null;
  if (country) out.nationality = country;
  return out;
}
