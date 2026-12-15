import { catalog } from './catalog';
import type { AnswerMap, FormField } from './types';

/**
 * A client's profile: the general details every application asks for, entered once.
 * It is not a separate record. Each field is the same shared answer the forms read, so a detail
 * typed in the profile is already on every form, and a detail typed on a form shows in the profile.
 */
const PROFILE_SECTION_IDS = ['personal', 'passport', 'contact', 'family', 'education', 'employment'] as const;
/** Held on the account itself (sign-in email, mobile, nationality), so not typed again here. */
const FROM_ACCOUNT = new Set(['email', 'phone', 'nationality']);

export interface ProfileSection { id: string; title: string; fields: FormField[] }

export function profileSections(): ProfileSection[] {
  const seen = new Set<string>();
  return PROFILE_SECTION_IDS.flatMap((id) => {
    const s = catalog.sections[id];
    if (!s || s.scoped) return [];
    const fields = s.fields.filter((f) => !FROM_ACCOUNT.has(f.key) && !seen.has(f.key) && (seen.add(f.key), true)).map((f): FormField => ({ ...f, required: false, scoped: false }));
    return fields.length ? [{ id, title: s.title, fields }] : [];
  });
}

export const profileFields = (): Map<string, FormField> => new Map(profileSections().flatMap((s) => s.fields.map((f): [string, FormField] => [f.key, f])));

/** How much of the profile is filled. */
export function profileProgress(answers: AnswerMap): { filled: number; total: number; percent: number } {
  const keys = [...profileFields().keys()], filled = keys.filter((k) => answers[k]?.value).length;
  return { filled, total: keys.length, percent: keys.length ? Math.round((filled / keys.length) * 100) : 0 };
}
