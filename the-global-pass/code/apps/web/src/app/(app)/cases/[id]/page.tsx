import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ActionButton, MarkRead } from '@/components/actions';
import { ApiForm } from '@/components/api-form';
import { PhaseSummary, StatusCard, TimelineSteps } from '@/components/case-bits';
import { DocumentRow, DocumentUpload, ReadDocument, ReadingWatch } from '@/components/document-upload';
import { AskIssuer } from '@/components/verification';
import { VerificationReport } from '@/components/verification-report';
import { PayButton, PaymentReturn } from '@/components/payment';
import { Icon, metaOf, Ring } from '@/components/icons';
import { formatDate, formatDateTime, formatSize, money, Next, RuleCard } from '@/components/ui';
import { api } from '@/lib/api';
import { clientForms, fileHref, formHref, formsLeft, plural, stageIndex, STAGES, statusTag } from '@/lib/case';
import type { CaseDocument, CasePayment, CaseView, CheckStatus, Me, Message, TimelineEvent } from '@/lib/types';

export const metadata: Metadata = { title: 'Case' };

const BY: Record<string, string> = { employer: 'Completed by the employer', sponsor: 'Completed by the sponsor', doctor: 'Completed by the panel physician', rep: 'Prepared by your lawyer', other: 'Completed by a third party', auto: 'Covered by the Documents tab' };

export default async function CasePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; payment?: string; show?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [me, c, events] = await Promise.all([api<Me>('/auth/me'), api<CaseView>(`/cases/${id}`), api<TimelineEvent[]>(`/cases/${id}/timeline`)]);
  const role = me.user.role;
  const isClient = role === 'client';
  const isAgent = role === 'agent'; // a partner working on their student's application
  const reviewer = !isClient && !isAgent; // staff and lawyers: they review, and they see the verification report
  const clientSide = isClient || isAgent || role === 'superadmin' || role === 'admin'; // who may upload, fill forms and submit
  const editable = c.status === 'draft' || c.status === 'changes_requested';
  const canEdit = clientSide && editable;
  const rules = c.compliance?.rules ?? [];
  const order: [string, string][] = [['docs', 'Documents'], ['forms', 'Application forms'], ['time', 'Timeline'], ['msg', 'Messages'], ...(reviewer ? [['verify', 'Compliance'] as [string, string]] : []), ...(rules.length ? [['rules', 'Visa conditions'] as [string, string]] : [])];
  const tab = order.find(([t]) => t === sp.tab)?.[0] ?? 'docs';
  const i = order.findIndex(([t]) => t === tab);
  const href = (t: string): string => `/cases/${id}?tab=${t}`;
  const left = formsLeft(c);
  const firstMissing = c.documents.find((d) => d.required && !d.file);
  const now = stageIndex(c.status);
  const [label, tone] = statusTag(c);
  const pay = c.payment;
  const payLabel = `Pay ${money(pay.total, pay.currency)}`;
  const mustPay = canEdit && pay.canPay; // everything else is complete: the fees are the last thing before submitting
  const submit = (small: boolean, variant: 'primary' | 'navy') => <ActionButton method="POST" path={`/cases/${id}/submit`} label="Submit application" confirm="Confirm: submit to the lawyer" variant={variant} small={small} arrow={small} href={href('time')} />;

  // Hero action: the one thing this person can do to move the case.
  const heroAction: ReactNode = reviewer && c.status === 'in_review'
    ? (
      <div className="actions" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
        <ActionButton method="POST" path={`/cases/${id}/request-changes`} label="Request changes" confirm="Confirm: send back" variant="onnavy" />
        <ActionButton method="POST" path={`/cases/${id}/file`} label="Approve and file" confirm="Confirm: mark as filed" variant="primary" disabled={!c.lawyer} />
      </div>
    )
    : c.status === 'filed' ? <span className="tag ok">Filed</span>
    : c.status === 'in_review' ? <span className="tag ok">In legal review</span>
    : canEdit && c.ready ? submit(false, 'primary')
    : mustPay ? <PayButton caseId={id} label={payLabel} />
    : canEdit ? <button className="btn amber" disabled>Submit application</button>
    : <span className={`tag ${tone}`}>{label}</span>;

  const nextText = c.unreadMessages ? (isClient ? `${c.lawyer?.name ?? 'Your lawyer'} sent you a message. Open the Messages tab.` : `${plural(c.unreadMessages, 'unread message')} on this case.`)
    : c.status === 'filed' ? `Filed by ${c.lawyer?.name ?? 'the lawyer'}. The decision will appear here.`
    : c.status === 'in_review' ? (isClient ? `Assigned to ${c.lawyer?.name ?? 'your lawyer'} for legal review. Change requests arrive here.` : c.lawyer ? 'Complete and ready for review. Approve and file, or request changes.' : `No lawyer is registered for ${c.country.name}. Add one before filing.`)
    : !clientSide ? 'The client is still preparing this application.'
    : c.status === 'changes_requested' && !firstMissing && !left.length && c.consent ? 'The reviewer asked for changes. Update the application and submit it again.'
    : firstMissing ? `Next to upload: ${firstMissing.name}`
    : left.length ? 'Documents complete. Fill and save each application form.'
    : !c.consent ? (isClient ? 'Documents and forms complete. Sign the consent on the Application forms tab.' : 'Documents and forms complete. The client has to sign the consent.')
    : mustPay ? `Documents, forms and consent are complete. Pay the fees of ${money(pay.total, pay.currency)} to submit.`
    : pay.status === 'due' ? 'The fees have to be paid before this application can be submitted.'
    : 'Everything is saved. Submit the application.';
  const nextAction: ReactNode = c.unreadMessages ? <Link className="btn sm" href={href('msg')}>{isClient ? 'Reply now' : 'Open messages'} <Icon name="arrow" size={16} /></Link>
    : !editable ? <Link className="btn sm" href={href('time')}>Track it <Icon name="arrow" size={16} /></Link>
    : !clientSide ? null
    : firstMissing ? <DocumentUpload caseId={id} docKey={firstMissing.key} name={firstMissing.name} has={false} small label="Upload now" />
    : left[0] ? <Link className="btn sm" href={formHref(id, left[0].code)}>Fill and save the forms <Icon name="arrow" size={16} /></Link>
    : !c.consent ? (isClient ? <Link className="btn sm" href={`${href('forms')}#consent`}>Sign the consent <Icon name="arrow" size={16} /></Link> : null)
    : mustPay ? <PayButton caseId={id} label={payLabel} small navy />
    : pay.status === 'due' ? null
    : submit(true, 'navy');

  const hint = tab === 'docs' ? (c.progress.missing.length ? `${plural(c.progress.missing.length, 'required document')} still to upload. You can continue and come back.` : 'All required documents are uploaded.')
    : tab === 'forms' ? `${[left.length ? `${plural(left.length, 'form')} to save` : '', c.consent ? '' : 'consent to sign'].filter(Boolean).join(' and ') || 'Forms are saved and the consent is signed'}.`
    : `Step ${i + 1} of ${order.length}`;

  return (
    <>
      <Link className="link" href="/cases"><Icon name="back" size={16} /> {isClient ? 'My cases' : 'All cases'}</Link>
      <section className="hero">
        <div className="hero-main">
          <div className="row" style={{ justifyContent: 'flex-start' }}>
            <span className="tile"><Icon name={metaOf(c.service.base)[0]} /></span>
            <span className="tag">{c.country.name}</span>
            {isClient ? null : <span className="tag">{c.client.name}</span>}
          </div>
          <h1>{c.service.name}</h1>
          <p>{c.service.who}</p>
          <div className="steps">{STAGES.map((name, n) => <span key={name} className={`step${n < now ? ' done' : ''}${n === now ? ' now' : ''}`}><b>{n < now ? '✓' : n + 1}</b>{name}</span>)}</div>
        </div>
        <div className="hero-side">
          <Ring percent={c.progress.percent} />
          <span style={{ color: '#C9D2E3' }}>{c.progress.have} of {c.progress.total} required documents</span>
          {heroAction}
        </div>
      </section>
      <StatusCard c={c} forClient={isClient} last={events[0]} />
      <Next action={nextAction}>{nextText}</Next>
      {sp.payment === 'return' || sp.payment === 'cancelled' ? <PaymentReturn caseId={id} cancelled={sp.payment === 'cancelled'} /> : null}
      <Fees id={id} pay={pay} mustPay={mustPay} canEdit={canEdit} staff={role === 'superadmin' || role === 'admin'} label={payLabel} serviceId={c.service.id} />
      <section className="card">
        <div className="tabs" role="tablist">
          <Link role="tab" aria-selected={tab === 'docs'} href={href('docs')}>Documents ({c.documents.length})</Link>
          <Link role="tab" aria-selected={tab === 'forms'} href={href('forms')}>Application forms ({c.forms.length})</Link>
          <Link role="tab" aria-selected={tab === 'time'} href={href('time')}>Timeline</Link>
          <Link role="tab" aria-selected={tab === 'msg'} href={href('msg')}>Messages{c.unreadMessages ? <span className="count">{c.unreadMessages}</span> : null}</Link>
          {!reviewer ? null : <Link role="tab" aria-selected={tab === 'verify'} href={href('verify')}>Compliance{c.verification.pending ? <span className="count">{c.verification.pending}</span> : null}</Link>}
          {rules.length ? <Link role="tab" aria-selected={tab === 'rules'} href={href('rules')}>Visa conditions ({rules.length})</Link> : null}
        </div>
        <div role="tabpanel">
          {tab === 'docs' ? <Documents c={c} canEdit={canEdit} isClient={isClient} staff={role === 'superadmin' || role === 'admin' || (isAgent && canEdit)} show={sp.show === 'todo' || sp.show === 'done' ? sp.show : 'all'} />
            : tab === 'forms' ? <Forms c={c} canEdit={canEdit} isClient={isClient} editable={editable} userName={me.user.name} />
            : tab === 'time' ? <><PhaseSummary c={c} events={events} now={Date.now()} forClient={isClient} /><TimelineSteps c={c} events={events} /></>
            : tab === 'msg' ? <Messages c={c} isClient={isClient || isAgent} />
            : tab === 'verify' && reviewer ? <VerificationReport caseId={id} />
            : <><p className="muted" style={{ marginBottom: 14 }}>Conditions to keep once the visa is granted. Breaking one can end the status.</p><div className="grid">{rules.map((r) => <RuleCard key={r.title} rule={r} />)}</div></>}
        </div>
        <div className="stepnav">
          {i > 0 ? <Link className="btn ghost" href={href(order[i - 1]![0])}><Icon name="back" size={16} /> Back: {order[i - 1]![1]}</Link> : <span />}
          <span className="muted">{hint}</span>
          {i < order.length - 1 ? <Link className="btn" href={href(order[i + 1]![0])}>Next: {order[i + 1]![1]} <Icon name="arrow" size={16} /></Link> : <Link className="btn ghost" href="/cases">{isClient ? 'My cases' : 'All cases'}</Link>}
        </div>
      </section>
      <p className="muted">Baseline checklist. The official portal or mission issues the definitive list, and requirements vary by nationality and office. A licensed reviewer confirms the final list and the current edition of each form.</p>
    </>
  );
}

/** Government fee, processing fee and what has been paid. Shown only when the service has a fee. */
function Fees({ id, pay, mustPay, canEdit, staff, label, serviceId }: { id: string; pay: CasePayment; mustPay: boolean; canEdit: boolean; staff: boolean; label: string; serviceId: string }) {
  const line = (name: string, amount: number, hint?: string | null) => (
    <div className="frow" key={name}><span>{name}{hint ? <small className="muted">{hint}</small> : null}</span><span /><strong style={{ justifySelf: 'end' }}>{money(amount, pay.currency)}</strong></div>
  );
  if (!pay.required) {
    return (
      <section className="card" id="fees">
        <div className="row"><h2>Fees and payment</h2><span className="tag">No fee set</span></div>
        <p className="muted">{staff ? 'No fee is set for this service, so the client submits without paying.' : 'No fee is set for this service, so there is nothing to pay here.'}</p>
        {staff ? <div className="row" style={{ marginTop: 14, justifyContent: 'flex-start' }}><Link className="btn ghost" href={`/services/${encodeURIComponent(serviceId)}#fees`}>Set the fees for this service</Link></div> : null}
      </section>
    );
  }
  return (
    <section className="card" id="fees">
      <div className="row">
        <h2>Fees and payment</h2>
        <span className={`tag ${pay.status === 'paid' ? 'ok' : 'warn'}`}>{pay.status === 'paid' ? `Paid ${pay.paidAt ? formatDate(pay.paidAt) : ''}` : 'To pay before submitting'}</span>
      </div>
      {line('Government fee', pay.government, pay.note)}
      {line('Processing fee', pay.processing)}
      {line('Total', pay.total)}
      {pay.status === 'paid' ? (
        <p className="muted" style={{ marginTop: 10 }}>{pay.paidVia === 'manual' ? 'Recorded by The Global Pass.' : pay.paidVia === 'mock' ? 'Test payment. No money was charged.' : 'Paid online.'}</p>
      ) : (
        <div className="row" style={{ marginTop: 14, justifyContent: 'flex-start' }}>
          {canEdit ? <PayButton caseId={id} label={label} disabled={!mustPay} /> : null}
          {canEdit && !mustPay ? <span className="muted">You can pay once the documents, the forms and the consent are complete.</span> : null}
          {staff ? <ActionButton method="POST" path={`/cases/${id}/payment/record`} body={{}} label="Record as paid offline" confirm="Confirm: fees received" /> : null}
        </div>
      )}
      {pay.testMode && pay.status !== 'paid' ? <p className="muted" style={{ marginTop: 10 }}>Test mode: no payment provider is connected, so no money is charged.</p> : null}
    </section>
  );
}

const CHECK_TAG: Record<CheckStatus, [string, string]> = { none: ['Not uploaded', ''], pending: ['Waiting for verification', 'warn'], verified: ['Verified', 'ok'], rejected: ['Rejected', 'bad'] };
const REQUEST_TEXT = { draft: 'Confirmation request waiting for our team to check the address of', sent: 'Confirmation requested from', confirmed: 'Confirmed by', denied: 'Not confirmed by', expired: 'No answer yet from' } as const;

function Documents({ c, canEdit, isClient, staff, show }: { c: CaseView; canEdit: boolean; isClient: boolean; staff: boolean; show: 'all' | 'todo' | 'done' }) {
  const required = c.documents.filter((d) => d.required);
  const optional = c.documents.filter((d) => !d.required);
  const uploaded = c.documents.filter((d) => d.file).length;
  const requiredDone = required.filter((d) => d.file).length;
  const todo = required.length - requiredDone;
  const visible = (d: CaseDocument): boolean => show === 'all' || (show === 'done' ? !!d.file : !d.file);
  const filters: [typeof show, string, number][] = [['all', 'All', c.documents.length], ['todo', 'To upload', c.documents.length - uploaded], ['done', 'Uploaded', uploaded]];
  const row = (d: CaseDocument, n: number) => (
    <DocumentRow key={d.key} caseId={c.id} docKey={d.key} enabled={canEdit} className={`doc${d.file ? ' done' : d.required ? ' need' : ''}`}>
      <span className="docmark" aria-hidden="true">{d.file ? '✓' : n}</span>
      <div className="docinfo">
        <h3>{d.name}</h3>
        {d.file
          ? <p className="docfile" title={d.file.fileName}>{d.file.fileName} · {formatSize(d.file.size)} · uploaded {formatDate(d.file.uploadedAt)}</p>
          : <p className="muted">{d.note}{d.read.fills ? ` Fills ${plural(d.read.fills, 'form field')}.` : ''}</p>}
        {d.file ? (
          <p className="doccheck">
            <span className={`tag ${CHECK_TAG[d.check.status][1]}`}>{CHECK_TAG[d.check.status][0]}</span>
            {d.check.status === 'rejected' && d.check.note ? <span className="docread failed">{d.check.note} Replace the file.</span> : null}
            {d.check.requests.map((r) => <span key={r.id} className="docread">{REQUEST_TEXT[r.status]} {r.issuerName}{r.status === 'sent' && r.sentAt ? `, ${formatDate(r.sentAt)}` : ''}.</span>)}
          </p>
        ) : null}
        {d.file && d.read.fills ? (
          <p className={`docread ${d.read.status}`} role="status">
            {d.read.status === 'reading' ? 'Reading this file to fill your forms…'
              : d.read.status === 'done' && d.read.found ? <>{plural(d.read.found, 'value')} read for the forms. <Link href={`/cases/${c.id}?tab=forms`}>Check them on the forms</Link></>
              : d.read.status === 'none' ? `Not read yet. Can fill ${plural(d.read.fills, 'form field')}.`
              : (d.read.note ?? 'This file could not be read automatically.')}
          </p>
        ) : null}
      </div>
      <div className="docact">
        {d.file ? (
          <>
            <a className="btn ghost sm" href={fileHref(c.id, d.key, true)} target="_blank" rel="noopener noreferrer" aria-label={`View ${d.name}`}>View</a>
            <a className="btn ghost sm" href={fileHref(c.id, d.key)} aria-label={`Download ${d.name}`}>Download</a>
            {canEdit ? <DocumentUpload caseId={c.id} docKey={d.key} name={d.name} has small /> : null}
            {(isClient ? canEdit : staff) && d.check.canAsk && d.check.status !== 'verified' ? <AskIssuer caseId={c.id} docKey={d.key} name={d.name} forClient={isClient} /> : null}
            {canEdit && d.read.fills && d.read.status !== 'reading' ? <ReadDocument caseId={c.id} docKey={d.key} name={d.name} label={d.read.status === 'done' && d.read.found ? 'Read again' : 'Fill forms from this'} /> : null}
            {canEdit ? <ActionButton method="DELETE" path={`/cases/${c.id}/documents/${encodeURIComponent(d.key)}`} label="Remove" confirm="Confirm remove" small /> : null}
          </>
        ) : (
          <>
            <span className={`tag ${d.required ? 'warn' : ''}`}>{d.required ? 'Required' : 'If it applies'}</span>
            {canEdit ? <DocumentUpload caseId={c.id} docKey={d.key} name={d.name} has={false} quiet={!d.required} /> : isClient ? null : <span className="tag">Not uploaded</span>}
          </>
        )}
      </div>
    </DocumentRow>
  );
  const group = (title: string, list: CaseDocument[], count: string) => {
    const rows = list.map((d, n) => [d, n + 1] as const).filter(([d]) => visible(d));
    return rows.length ? <><h4 className="docgroup">{title}<span>{count}</span></h4>{rows.map(([d, n]) => row(d, n))}</> : null;
  };
  const anything = c.documents.some(visible);
  return (
    <>
      <div className="dochead">
        <div>
          <h3>{todo ? `${plural(todo, 'required document')} to upload` : 'All required documents are uploaded'}</h3>
          <p className="muted">{requiredDone} of {required.length} required on file. {canEdit ? 'Choose a file or drop it on a row. ' : ''}PDF, JPEG, PNG or WebP, up to 15 MB each.</p>
          <div className="bar"><i style={{ width: `${required.length ? Math.round((requiredDone / required.length) * 100) : 100}%` }} /></div>
          {uploaded ? <p className="muted" style={{ marginTop: 8 }}>{c.verification.verified} of {uploaded} uploaded {uploaded === 1 ? 'document' : 'documents'} verified{c.verification.rejected ? `, ${c.verification.rejected} rejected` : ''}. {c.verification.required ? (isClient ? 'The Global Pass verifies each document before the application goes to the lawyer.' : 'The application can be submitted once every required document is verified.') : ''}</p> : null}
        </div>
        <nav className="seg" aria-label="Show documents">
          {filters.map(([id, label, count]) => <Link key={id} href={`/cases/${c.id}?tab=docs${id === 'all' ? '' : `&show=${id}`}`} aria-current={show === id ? 'true' : undefined} scroll={false}>{label} ({count})</Link>)}
        </nav>
      </div>
      {group('Required', required, `${requiredDone} of ${required.length}`)}
      {group(`If it applies to ${isClient ? 'you' : 'the client'}`, optional, `${optional.filter((d) => d.file).length} of ${optional.length}`)}
      {anything ? null : <p className="muted" style={{ padding: '22px 0' }}>{show === 'todo' ? 'Nothing left to upload.' : 'No document uploaded yet.'}</p>}
      <ReadingWatch active={c.documents.some((d) => d.file && d.read.status === 'reading')} />
      <p className="muted" style={{ marginTop: 14 }}>
        One upload is reused by every application that needs the same document.
        {c.reading.enabled ? ` Uploaded documents are read automatically to fill ${isClient ? 'your' : 'the'} forms. Every value read is marked on the form until ${isClient ? 'you check' : 'the client checks'} and save${isClient ? '' : 's'} it.` : ''}
        {c.reading.testMode ? ' Test mode: the values are samples, not read from the file.' : ''}
      </p>
    </>
  );
}

function Forms({ c, canEdit, isClient, editable, userName }: { c: CaseView; canEdit: boolean; isClient: boolean; editable: boolean; userName: string }) {
  const mine = clientForms(c);
  const done = mine.filter((f) => f.complete).length;
  const group = (title: string, side: ReactNode, body: ReactNode, id?: string) => (
    <div className="fgroup" id={id}><div className="row"><p className="sub" style={{ padding: 0 }}>{title}</p>{side}</div>{body}</div>
  );
  const ro = (label: string, value: string) => (
    <div className="frow" key={label}><span>{label}</span><input className="fin" value={value} disabled readOnly aria-label={label} /><span className="tag ok">Profile</span></div>
  );
  const l = c.lawyer;
  return (
    <>
      <div className="fhead">
        <div>
          <h3>Application forms</h3>
          <p className="muted">{mine.length ? `${done} of ${mine.length} forms saved` : 'No form to fill on this service'}. Answers given once are reused on every form.</p>
          {mine.length ? <div className="bar" style={{ marginTop: 10, maxWidth: 320 }}><i style={{ width: `${Math.round((done / mine.length) * 100)}%` }} /></div> : null}
        </div>
        {canEdit && c.ready ? <ActionButton method="POST" path={`/cases/${c.id}/submit`} label="Submit application" confirm="Confirm: submit to the lawyer" variant="primary" arrow href={`/cases/${c.id}?tab=time`} /> : null}
      </div>
      <Next>
        {c.status === 'filed' ? `Filed by ${l?.name ?? 'the lawyer'}.`
          : c.status === 'in_review' ? `Assigned to ${l?.name ?? 'the lawyer'} for legal review.`
          : c.ready ? `Everything is saved. Submit the application${l ? ` and it is assigned to ${l.name} (${l.role})` : ''}.`
          : c.payment.canPay ? 'Everything is saved. Pay the fees above to submit the application.'
          : l ? `Fill and save each form, upload the documents and sign the consent. On submit, the application is assigned to ${l.name} (${l.role}).`
          : `Fill and save each form, upload the documents and sign the consent, then submit. No lawyer is registered for ${c.country.name} yet.`}
      </Next>
      {c.forms.map((f, n) => {
        const client = f.filledBy === 'client';
        const canSkip = canEdit && client && f.code !== mine[0]?.code; // the first form is the main application and cannot be skipped
        return (
          <div className="item" key={f.code}>
            <div className="info"><span className="code">{f.code}</span><div><h3>{f.title}</h3><p className="muted">{f.authority}</p></div></div>
            <div className="actions">
              {!client ? <span className="tag">{BY[f.filledBy] ?? f.filledBy}</span>
                : f.skipped ? <><span className="tag">Does not apply to me</span>{canSkip ? <ActionButton method="PUT" path={`/cases/${c.id}/forms/${encodeURIComponent(f.code)}/skip`} body={{ skipped: false }} label="Undo" /> : null}</>
                : (
                  <>
                    <span className={`tag ${f.complete ? 'ok' : f.toCheck || f.filled ? 'warn' : ''}`}>{f.complete ? 'Saved' : f.filled ? 'Filled, not saved' : `${f.done} of ${f.need} answers`}</span>
                    {canSkip && !f.complete ? <ActionButton method="PUT" path={`/cases/${c.id}/forms/${encodeURIComponent(f.code)}/skip`} body={{ skipped: true }} label="Does not apply" /> : null}
                    <Link className={`btn${f.complete || !canEdit ? ' ghost' : ''}`} href={formHref(c.id, f.code)}>{!canEdit ? 'View' : f.complete ? 'Edit' : f.filled ? 'Review and save' : 'Fill form'}</Link>
                  </>
                )}
              {f.officialUrl ? <a href={f.officialUrl} target="_blank" rel="noopener noreferrer">Official form ↗</a> : null}
              <span className="sr">Form {n + 1} of {c.forms.length}</span>
            </div>
          </div>
        );
      })}
      {/* The representative block is for the agency side only. */}
      {isClient ? null : group('Representative', <span className={`tag ${c.lawyerAssigned ? 'ok' : ''}`}>{c.lawyerAssigned ? 'Appointed' : l ? 'Assigned on submit' : 'None'}</span>,
        l ? <>{ro('Representative', l.name)}{ro('Authorised as', l.role)}{l.licenceNumber ? ro(l.idLabel, l.licenceNumber) : null}{ro('Email', l.email)}</>
          : <p className="muted" style={{ marginTop: 8 }}>No lawyer is registered for {c.country.name} yet. When one is, their name and number are filled here by default.</p>)}
      {group('Consent', <span className={`tag ${c.consent ? 'ok' : 'warn'}`}>{c.consent ? 'Signed' : 'Not signed'}</span>,
        c.consent ? (
          <>
            <p style={{ marginTop: 8, fontWeight: 600 }}>Signed by {c.consent.signedName} on {formatDate(c.consent.signedAt)}</p>
            <ul className="terms">{c.consent.terms.map((t) => <li key={t}>{t}</li>)}</ul>
            {isClient && editable ? <div><ActionButton method="DELETE" path={`/cases/${c.id}/consent`} label="Withdraw consent" confirm="Confirm withdraw" /></div> : null}
          </>
        ) : (
          <>
            <ul className="terms">{c.consentTerms.map((t) => <li key={t}>{t}</li>)}</ul>
            {isClient && editable ? (
              <ApiForm method="PUT" path={`/cases/${c.id}/consent`} submitLabel="Sign consent"
                fields={[
                  { name: 'accepted', label: 'I have read and accept every statement above.', type: 'accept', required: true },
                  { name: 'signedName', label: 'Full name as signature', required: true, wide: true, minLength: 2, maxLength: 160, autoComplete: 'name', defaultValue: userName },
                ]} />
            ) : <p className="muted">{isClient ? 'The application has been submitted, so the consent can no longer be changed.' : 'Only the client can sign the consent.'}</p>}
          </>
        ), 'consent')}
    </>
  );
}

const STATUS_TAG: Record<Message['status'], [string, string]> = { open: ['Waiting for a reply', 'warn'], answered: ['Answered', 'ok'], given: ['Consent given', 'ok'], declined: ['Consent declined', 'bad'] };

async function Messages({ c, isClient }: { c: CaseView; isClient: boolean }) {
  const list = await api<Message[]>(`/cases/${c.id}/messages`);
  const base = `/cases/${c.id}/messages`;
  const other = isClient ? 'lawyer' : 'client';
  const unread = list.filter((m) => m.unread).length;
  const card = (m: Message) => {
    const closed = m.status !== 'open';
    // The request line shows whether its recipient has read it; the reply line shows the same for the reply.
    const requestBadge = m.mine ? (m.status === 'open' ? (m.readByOtherSide ? <span className="tag">Read by {other}</span> : <span className="tag unread">Not read by {other}</span>) : null)
      : m.unread && !closed ? <span className="tag unread">Unread</span> : <span className="tag">Read</span>;
    const replyBadge = m.mine ? (m.unread ? <span className="tag unread">Unread</span> : <span className="tag">Read</span>)
      : m.readByOtherSide ? <span className="tag">Read by {other}</span> : <span className="tag unread">Not read by {other}</span>;
    return (
      <div className={`fgroup msgcard${m.unread ? ' unread' : ''}`} key={m.id}>
        <div className="row">
          <p className="sub" style={{ padding: 0 }}>{m.kind === 'consent' ? 'Consent request' : 'Question'} · from {m.mine ? 'you' : m.authorName} · {formatDateTime(m.createdAt)}</p>
          <div className="actions" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{requestBadge}<span className={`tag ${STATUS_TAG[m.status][1]}`}>{STATUS_TAG[m.status][0]}</span></div>
        </div>
        {m.title ? <h3 style={{ marginTop: 10 }}>{m.title}</h3> : null}
        <p style={{ marginTop: 8, whiteSpace: 'pre-wrap' }}>{m.text}</p>
        {closed ? (
          <div className="bubble">
            <div className="row"><p className="sub" style={{ padding: 0 }}>{m.status === 'answered' ? 'Reply' : m.status === 'given' ? `Signed by ${m.signedName ?? 'the client'}` : 'Declined'} · {formatDateTime(m.repliedAt)}</p>{replyBadge}</div>
            {m.reply ? <p style={{ whiteSpace: 'pre-wrap' }}>{m.reply}</p> : null}
          </div>
        ) : m.canRespond && m.kind === 'question' ? (
          <div style={{ marginTop: 12 }}>
            <ApiForm method="POST" path={`${base}/${m.id}/reply`} submitLabel="Send answer" fields={[{ name: 'reply', label: 'Your answer', type: 'textarea', required: true }]} />
          </div>
        ) : m.canRespond && isClient ? (
          <div style={{ marginTop: 12 }} className="stack">
            <ApiForm method="POST" path={`${base}/${m.id}/grant`} submitLabel="Give consent"
              fields={[
                { name: 'accepted', label: 'I have read this and I give my consent.', type: 'accept', required: true },
                { name: 'signedName', label: 'Full name as signature', required: true, wide: true, minLength: 2, maxLength: 160 },
              ]} />
            <div><ActionButton method="POST" path={`${base}/${m.id}/decline`} label="Decline" confirm="Confirm decline" /></div>
          </div>
        ) : null}
      </div>
    );
  };
  return (
    <>
      <MarkRead caseId={c.id} unread={c.unreadMessages} />
      {list.length
        ? <><p className="muted" style={{ marginBottom: 4 }}>{unread} unread when you opened this tab · {list.length} in total</p>{list.map(card)}</>
        : <p className="muted">{isClient ? 'No questions from your lawyer. You will see them here and in Updates.' : 'No questions or consent requests on this case yet.'}</p>}
      {isClient ? (
        <div className="fgroup">
          <p className="sub" style={{ padding: '0 0 10px' }}>Ask {c.lawyer?.name ?? 'your lawyer'} a question</p>
          <ApiForm method="POST" path={base} fixed={{ kind: 'question' }} submitLabel="Send question" fields={[{ name: 'text', label: 'Your question', type: 'textarea', required: true }]} />
        </div>
      ) : (
        <div className="cols" style={{ marginTop: 14 }}>
          <div className="fgroup" style={{ flex: '1 1 300px', margin: 0 }}>
            <p className="sub" style={{ padding: '0 0 10px' }}>Ask the client a question</p>
            <ApiForm method="POST" path={base} fixed={{ kind: 'question' }} submitLabel="Send question" fields={[{ name: 'text', label: 'Question', type: 'textarea', required: true, hint: 'For example: please confirm your intended travel date.' }]} />
          </div>
          <div className="fgroup" style={{ flex: '1 1 300px', margin: 0 }}>
            <p className="sub" style={{ padding: '0 0 10px' }}>Request a consent</p>
            <ApiForm method="POST" path={base} fixed={{ kind: 'consent' }} submitLabel="Request consent"
              fields={[
                { name: 'title', label: 'What the consent is for', required: true, wide: true, maxLength: 200 },
                { name: 'text', label: 'The exact statement the client agrees to', type: 'textarea', required: true },
              ]} />
          </div>
        </div>
      )}
      <p className="muted" style={{ marginTop: 12 }}>Every question, answer and consent is recorded on the timeline.</p>
    </>
  );
}
