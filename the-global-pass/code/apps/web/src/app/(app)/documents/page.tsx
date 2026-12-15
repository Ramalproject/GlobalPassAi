import type { Metadata } from 'next';
import { ActionButton } from '@/components/actions';
import { DocumentUpload } from '@/components/document-upload';
import { Icon } from '@/components/icons';
import { formatDate, formatSize } from '@/components/ui';
import { fileHref } from '@/lib/case';
import { loadCases } from '@/lib/data';
import type { CaseDocument } from '@/lib/types';

export const metadata: Metadata = { title: 'Documents' };

interface Entry { doc: CaseDocument; caseId: string; editable: boolean; services: string[] }

/** The client's document vault: one upload per document, reused by every application that asks for it. */
export default async function DocumentsPage() {
  const { views } = await loadCases('', 50);
  const byKey = new Map<string, Entry>();
  for (const c of views) {
    const editable = c.status === 'draft' || c.status === 'changes_requested';
    for (const d of c.documents) {
      const seen = byKey.get(d.key);
      // Prefer an open application as the place to upload from.
      if (!seen) byKey.set(d.key, { doc: d, caseId: c.id, editable, services: [c.service.name] });
      else { seen.services.push(c.service.name); if (!seen.editable && editable) Object.assign(seen, { caseId: c.id, editable, doc: d.file ? d : seen.doc }); }
    }
  }
  const open = new Set(views.filter((c) => c.status === 'draft' || c.status === 'changes_requested').flatMap((c) => c.documents.filter((d) => d.required && !d.file).map((d) => d.key)));
  const entries = [...byKey.values()];
  const needed = entries.filter((e) => open.has(e.doc.key));
  const onFile = entries.filter((e) => e.doc.file);
  const row = ({ doc: d, caseId, editable, services }: Entry, required: boolean) => (
    <div className="item" key={d.key}>
      <div className="info">
        <span className={`tile ${d.file ? 't-c' : 't-a'}`}><Icon name="file" /></span>
        <div><h3>{d.name}</h3><p className="muted">{d.file ? `${formatSize(d.file.size)} · uploaded ${formatDate(d.file.uploadedAt)} · ` : `${d.note ?? ''} `}Used by {services.length === 1 ? services[0] : `${services.length} applications`}</p></div>
      </div>
      <div className="actions">
        {d.file ? <span className="tag ok" title={d.file.fileName}>{d.file.fileName}</span> : <span className={`tag ${required ? 'bad' : ''}`}>{required ? 'Required' : 'If it applies'}</span>}
        {d.file ? <><a className="btn ghost" href={fileHref(caseId, d.key, true)} target="_blank" rel="noopener noreferrer" aria-label={`View ${d.name}`}>View</a><a className="btn ghost" href={fileHref(caseId, d.key)} aria-label={`Download ${d.name}`}>Download</a></> : null}
        {editable ? <DocumentUpload caseId={caseId} docKey={d.key} name={d.name} has={!!d.file} /> : null}
        {editable && d.file ? <ActionButton method="DELETE" path={`/cases/${caseId}/documents/${encodeURIComponent(d.key)}`} label="Remove" confirm="Confirm remove" /> : null}
      </div>
    </div>
  );
  return (
    <>
      <header><h1>Documents</h1><p className="muted">Upload once. Each document is reused by every service that needs it.</p></header>
      {needed.length ? <section className="card"><h2>Needed by your cases</h2>{needed.map((e) => row(e, true))}</section> : null}
      <section className="card">
        <h2>On file</h2>
        {onFile.length ? onFile.map((e) => row(e, false)) : (
          <div className="empty"><span className="tile t-a"><Icon name="folder" /></span><p className="muted">No documents yet. Start a service to see what to upload.</p></div>
        )}
      </section>
    </>
  );
}
