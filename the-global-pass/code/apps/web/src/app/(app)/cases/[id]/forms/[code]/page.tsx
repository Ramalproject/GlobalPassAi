import type { Metadata } from 'next';
import { FormEditor } from '@/components/form-editor';
import { api } from '@/lib/api';
import { clientForms } from '@/lib/case';
import type { CaseView, FormView, Me } from '@/lib/types';

export const metadata: Metadata = { title: 'Form' };

/** Route parameters can arrive percent-encoded (form codes contain spaces). */
function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export default async function FormPage({ params }: { params: Promise<{ id: string; code: string }> }) {
  const { id, code: raw } = await params;
  const code = safeDecode(raw);
  const [me, form, c] = await Promise.all([api<Me>('/auth/me'), api<FormView>(`/cases/${id}/forms/${encodeURIComponent(code)}`), api<CaseView>(`/cases/${id}`)]);
  const mine = clientForms(c).filter((f) => !f.skipped);
  const position = Math.max(1, mine.findIndex((f) => f.code === form.code) + 1);
  return (
    // The key resets the editor's state when moving to another form.
    <FormEditor
      key={form.code}
      caseId={id}
      form={form}
      canEdit={me.user.role !== 'lawyer'}
      serviceName={c.service.name}
      countryName={c.country.name}
      position={position}
      total={Math.max(mine.length, 1)}
      othersSaved={clientForms(c).filter((f) => f.code !== form.code).every((f) => f.complete)}
      documentsMissing={c.progress.missing.length}
      consentSigned={!!c.consent}
      lawyer={c.lawyer}
    />
  );
}
