import { catalog } from './catalog';
import type { AnswerMap, FormDefinition, FormField, FormSection, FormStatus, Service } from './types';

/** Key under which a case-specific answer is stored. Personal answers use the bare key. */
export const scopedKey = (caseId: string, key: string): string => `${caseId}:${key}`;
export const declarationKey = (code: string): string => `decl_${code}`;

/**
 * Resolves the entry version of a form for one service: its sections, in the order the country uses,
 * with duplicate questions removed and a declaration appended.
 */
export function formDefinition(code: string, service: Service): FormDefinition {
  const meta = catalog.forms[code];
  if (!meta) throw new Error(`Unknown form: ${code}`);
  if (meta.filledBy !== 'client') return { code, filledBy: meta.filledBy, sections: [], fields: [] };

  const seen = new Set<string>();
  const ids = [...new Set(meta.sections.map((id) => (id === 'PURPOSE' ? catalog.purpose[service.base] : id)).filter((id): id is string => !!id))];
  const sections: FormSection[] = [];
  for (const id of ids) {
    const sec = catalog.sections[id];
    if (!sec) continue;
    const fields: FormField[] = sec.fields.filter((f) => !seen.has(f.key) && seen.add(f.key)).map((f) => ({ ...f, scoped: sec.scoped }));
    if (fields.length) sections.push({ id, title: catalog.titles[service.countryId]?.[id] ?? sec.title, fields });
  }
  sections.push({
    id: 'declaration',
    title: catalog.declarationTitle[service.countryId] ?? 'Declaration',
    fields: [{ key: declarationKey(code), label: 'I declare that the answers on this form are true and complete', type: 'check', required: true, scoped: true }],
  });
  return { code, filledBy: 'client', sections, fields: sections.flatMap((s) => s.fields) };
}

/** Forms of a service that the client fills in the portal. */
export const clientForms = (service: Service): string[] => service.forms.filter((c) => catalog.forms[c]?.filledBy === 'client');

/** Looks an answer up: the case-specific value wins over the personal one. */
export function answerFor(field: FormField, caseId: string, answers: AnswerMap) {
  return (field.scoped ? answers[scopedKey(caseId, field.key)] : undefined) ?? answers[field.key];
}

/** A form counts as complete only when every required answer is confirmed and the form has been saved. */
export function formStatus(def: FormDefinition, caseId: string, answers: AnswerMap, flags: { saved: boolean; skipped: boolean }): FormStatus {
  const need = def.fields.filter((f) => f.required);
  let done = 0;
  let toCheck = 0;
  for (const f of need) {
    const a = answerFor(f, caseId, answers);
    if (a?.value && a.confirmed) done += 1;
    else if (a?.value) toCheck += 1;
  }
  const filled = done === need.length;
  return {
    need: need.length, done, toCheck, filled, saved: flags.saved, skipped: flags.skipped,
    complete: def.filledBy !== 'client' || flags.skipped || (filled && flags.saved),
  };
}

const YES_NO = ['No', 'Yes'];
/** Allowed values of a choice field, or null for free text. */
export function optionsOf(field: FormField): string[] | null {
  if (field.type === 'yn') return YES_NO;
  if (field.type === 'check') return ['Yes'];
  if (field.type.startsWith('sel:')) return field.type.slice(4).split('|');
  return null;
}

/** Validates one submitted value against its field. Returns an error message or null. */
export function validateAnswer(field: FormField, value: string): string | null {
  if (value === '') return null; // clearing an answer is always allowed
  if (value.length > 2000) return `${field.label}: too long`;
  const options = optionsOf(field);
  if (options && !options.includes(value)) return `${field.label}: must be one of ${options.join(', ')}`;
  if (field.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return `${field.label}: use the format YYYY-MM-DD`;
  return null;
}
