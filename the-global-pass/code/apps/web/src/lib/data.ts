import { api } from './api';
import type { CaseListItem, CaseView, Page, TimelineEvent } from './types';

/**
 * The caller's cases with their full view (documents, forms, consent, steps).
 * One request per case: fine for a client's handful of applications and for one page of an agency's list.
 * A summary endpoint is the next step if an agency page needs more than this.
 */
export async function loadCases(query = '', pageSize = 25): Promise<{ list: Page<CaseListItem>; views: CaseView[] }> {
  const list = await api<Page<CaseListItem>>(`/cases?pageSize=${pageSize}${query ? `&${query}` : ''}`);
  const views = await Promise.all(list.items.map((c) => api<CaseView>(`/cases/${c.id}`)));
  return { list, views };
}

export async function loadTimelines(ids: string[]): Promise<Record<string, TimelineEvent[]>> {
  const all = await Promise.all(ids.map((id) => api<TimelineEvent[]>(`/cases/${id}/timeline`)));
  return Object.fromEntries(ids.map((id, i) => [id, all[i] ?? []]));
}
