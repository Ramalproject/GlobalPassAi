'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { call, RequestError } from '@/lib/client';
import type { Fee } from '@/lib/types';
import { money } from './ui';

const CURRENCIES = ['CAD', 'USD', 'AUD', 'GBP', 'EUR', 'AED', 'INR'];
const FILTERS = [['all', 'All'], ['set', 'With a fee'], ['none', 'No fee']] as const;
type Filter = (typeof FILTERS)[number][0];

export interface FeeItem { fee: Fee; name: string }
/** agent: the processing fee for applications through an agent. Empty means the same as for students. */
interface Draft { currency: string; government: string; processing: string; agent: string }

const text = (minor: number): string => (minor / 100).toFixed(2);
/** Reads "185", "185.5" or "1,260.00" as minor units. Returns null for anything that is not a non-negative amount. */
function minor(value: string): number | null {
  const clean = value.replace(/[,\s]/g, '');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}
const draftOf = (f: Fee): Draft => ({ currency: f.currency, government: text(f.government), processing: text(f.processing), agent: f.agentProcessing === null ? '' : text(f.agentProcessing) });

/** Every service of one country with its government fee and processing fee, editable in place. */
export function FeeTable({ items }: { items: FeeItem[] }) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [bulk, setBulk] = useState('');
  const [bulkNote, setBulkNote] = useState<{ ok: boolean; text: string } | null>(null);

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items.filter(({ fee, name }) => (!needle || name.toLowerCase().includes(needle)) && (filter === 'all' || (filter === 'set') === fee.total > 0));
  }, [items, query, filter]);

  const edit = (f: Fee, patch: Partial<Draft>): void => {
    setDrafts((d) => ({ ...d, [f.serviceId]: { ...(d[f.serviceId] ?? draftOf(f)), ...patch } }));
    setNotes(({ [f.serviceId]: _old, ...rest }) => rest);
  };
  const forget = (id: string): void => setDrafts(({ [id]: _gone, ...rest }) => rest);

  async function put(f: Fee, d: Draft): Promise<string | null> {
    const government = minor(d.government);
    const processing = minor(d.processing);
    const agent = d.agent.trim() ? minor(d.agent) : null;
    if (government === null || processing === null || (d.agent.trim() && agent === null)) return 'Enter amounts as numbers, for example 185 or 185.50.';
    try {
      await call('PUT', `/fees/${encodeURIComponent(f.serviceId)}`, { currency: d.currency, governmentAmount: government / 100, processingAmount: processing / 100, agentProcessingAmount: agent === null ? null : agent / 100 });
      return null;
    } catch (err) {
      return err instanceof RequestError ? err.message : 'Something went wrong. Try again.';
    }
  }

  async function save(f: Fee): Promise<void> {
    setBusy(f.serviceId);
    const problem = await put(f, drafts[f.serviceId] ?? draftOf(f));
    setNotes((n) => ({ ...n, [f.serviceId]: problem ? { ok: false, text: problem } : { ok: true, text: 'Saved' } }));
    if (!problem) { forget(f.serviceId); router.refresh(); }
    setBusy(null);
  }

  async function reset(f: Fee): Promise<void> {
    setBusy(f.serviceId);
    try {
      await call('DELETE', `/fees/${encodeURIComponent(f.serviceId)}`);
      forget(f.serviceId);
      setNotes((n) => ({ ...n, [f.serviceId]: { ok: true, text: 'Back to default' } }));
      router.refresh();
    } catch (err) {
      setNotes((n) => ({ ...n, [f.serviceId]: { ok: false, text: err instanceof RequestError ? err.message : 'Something went wrong. Try again.' } }));
    }
    setBusy(null);
  }

  /** Sets one processing fee on every service in view, keeping each government fee as it is. */
  async function applyToAll(): Promise<void> {
    if (minor(bulk) === null) { setBulkNote({ ok: false, text: 'Enter an amount, for example 250.' }); return; }
    setBusy('*');
    setBulkNote(null);
    let failed = 0;
    for (const { fee } of shown) if (await put(fee, { ...draftOf(fee), processing: bulk })) failed += 1;
    setBulkNote(failed ? { ok: false, text: `${failed} of ${shown.length} could not be saved. Try again.` } : { ok: true, text: `Processing fee set on ${shown.length} services.` });
    setDrafts({});
    router.refresh();
    setBusy(null);
  }

  return (
    <>
      <div className="feebar">
        <label className="feesearch"><span className="sr">Search services</span><input className="fin" type="search" placeholder="Search services" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <div className="seg" role="group" aria-label="Show">
          {FILTERS.map(([id, label]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}
        </div>
        <div className="feebulk">
          <label htmlFor="bulk-fee">Processing fee for all {shown.length} shown</label>
          <input className="fin" id="bulk-fee" inputMode="decimal" placeholder="0.00" value={bulk} onChange={(e) => setBulk(e.target.value)} />
          <button className="btn" type="button" disabled={busy !== null || !bulk.trim() || !shown.length} onClick={applyToAll}>{busy === '*' ? 'Applying…' : 'Apply'}</button>
        </div>
      </div>
      {bulkNote ? <div className={`note ${bulkNote.ok ? 'ok' : 'error'}`} role="status">{bulkNote.text}</div> : null}
      <div className="feegrid feehead" aria-hidden="true"><span>Service</span><span>Currency</span><span>Government fee</span><span>Processing fee</span><span>Agent processing fee</span><span className="num">Student pays</span><span /></div>
      {shown.length ? shown.map(({ fee, name }) => {
        const d = drafts[fee.serviceId];
        const v = d ?? draftOf(fee);
        const dirty = !!d && (d.currency !== fee.currency || d.government !== text(fee.government) || d.processing !== text(fee.processing) || d.agent !== draftOf(fee).agent);
        const g = minor(v.government);
        const p = minor(v.processing);
        const note = notes[fee.serviceId];
        const changedDefault = fee.source === 'agency' && fee.catalogueGovernment !== null && (fee.government !== fee.catalogueGovernment || fee.currency !== fee.catalogueCurrency);
        return (
          <form className={`feegrid feeline${dirty ? ' dirty' : ''}`} key={fee.serviceId} onSubmit={(e) => { e.preventDefault(); void save(fee); }}>
            <div className="feename">
              <strong>{name}</strong>
              <small className="muted">
                {fee.catalogueGovernment !== null ? `Official fee ${money(fee.catalogueGovernment, fee.catalogueCurrency ?? fee.currency)}${changedDefault ? ', changed by you' : ''}. ` : 'No official figure on file. '}
                {fee.note ?? ''}
              </small>
            </div>
            <label><span className="sr">Currency for {name}</span>
              <select className="fin" value={v.currency} onChange={(e) => edit(fee, { currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
            </label>
            <label><span className="sr">Government fee for {name}</span><input className="fin num" inputMode="decimal" value={v.government} onChange={(e) => edit(fee, { government: e.target.value })} aria-invalid={g === null} /></label>
            <label><span className="sr">Processing fee for {name}</span><input className="fin num" inputMode="decimal" value={v.processing} onChange={(e) => edit(fee, { processing: e.target.value })} aria-invalid={p === null} /></label>
            <label><span className="sr">Agent processing fee for {name}</span><input className="fin num" inputMode="decimal" value={v.agent} placeholder="Same" onChange={(e) => edit(fee, { agent: e.target.value })} aria-invalid={!!v.agent.trim() && minor(v.agent) === null} /></label>
            <strong className="num feetotal">{g !== null && p !== null ? (g + p > 0 ? money(g + p, v.currency) : 'No fee') : '—'}</strong>
            <div className="feeact">
              {dirty ? <button className="btn sm" type="submit" disabled={busy !== null}>{busy === fee.serviceId ? 'Saving…' : 'Save'}</button> : null}
              {dirty ? <button className="btn ghost sm" type="button" onClick={() => forget(fee.serviceId)}>Undo</button> : null}
              {!dirty && fee.source === 'agency' ? <button className="link" type="button" disabled={busy !== null} onClick={() => void reset(fee)}>{fee.catalogueGovernment !== null ? 'Reset to official fee' : 'Remove fee'}</button> : null}
              {note ? <span className={`tag ${note.ok ? 'ok' : 'bad'}`} role="status">{note.text}</span> : null}
            </div>
          </form>
        );
      }) : <p className="muted" style={{ padding: '18px 0' }}>No service matches.</p>}
    </>
  );
}
