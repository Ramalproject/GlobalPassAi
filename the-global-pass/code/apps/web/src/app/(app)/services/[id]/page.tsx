import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ActionButton } from '@/components/actions';
import { ApiForm } from '@/components/api-form';
import { AskAssistant } from '@/components/assistant';
import { Icon, metaOf, Ring } from '@/components/icons';
import { money, Next, RuleCard } from '@/components/ui';
import { api, apiOptional } from '@/lib/api';
import { STAGES } from '@/lib/case';
import { isStaffRole, type CaseListItem, type Fee, type Me, type Page, type ServiceDetail, type UserRow } from '@/lib/types';

export const metadata: Metadata = { title: 'Service' };

const BY: Record<string, string> = { client: 'Filled here by you', employer: 'Completed by the employer', sponsor: 'Completed by the sponsor', doctor: 'Completed by the panel physician', rep: 'Prepared by your lawyer', other: 'Completed by a third party', auto: 'Covered by the Documents tab' };
const TABS = [['docs', 'Documents'], ['forms', 'Application forms'], ['rules', 'Visa conditions']] as const;

/** A service before it is started: its checklist, forms and rules, with one action, "Start the process". */
export default async function ServicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; student?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const me = await api<Me>('/auth/me');
  // A client sees the checklist for their own nationality; staff see every document.
  const nat = me.user.role === 'client' && me.user.nationality ? `?nationality=${me.user.nationality}` : '';
  const service = await api<ServiceDetail>(`/catalog/services/${encodeURIComponent(id)}${nat}`);
  const isClient = me.user.role === 'client';
  if (isClient) {
    // A client has at most one application per service: continue it instead of showing the preview.
    const mine = await api<Page<CaseListItem>>('/cases?pageSize=100');
    const existing = mine.items.find((c) => c.serviceId === service.id);
    if (existing) redirect(`/cases/${existing.id}`);
  }
  const staff = isStaffRole(me.user.role);
  const fee = await api<Fee>(`/fees/${encodeURIComponent(service.id)}`);
  const amount = (minor: number): string => (minor / 100).toFixed(2);
  const isAgent = me.user.role === 'agent';
  const clients = ((staff ? await apiOptional<UserRow[]>('/users?role=client') : isAgent ? await apiOptional<UserRow[]>('/agent/students') : null) ?? []).filter((u) => u.status === 'active');
  const startFor = (
        <section className="card">
          <h2>{isAgent ? 'Start for one of your students' : 'Start for a client'}</h2>
          {clients.length ? (
            <ApiForm method="POST" path="/cases" fixed={{ serviceId: service.id }} href="/cases/{id}" submitLabel="Start application"
              fields={[
                { name: 'clientId', label: isAgent ? 'Student' : 'Client', type: 'select', required: true, defaultValue: clients.find((c) => c.id === sp.student)?.id ?? (isAgent ? clients[0]?.id : undefined), options: clients.map((c) => ({ value: c.id, label: `${c.name} · ${c.email}` })) },
                { name: 'externalRef', label: 'Your reference', maxLength: 128, hint: 'Optional. For example the lead id in your CRM.' },
              ]} />
          ) : <p className="muted">{isAgent ? <>Add a student under <Link href="/students">My students</Link> first.</> : 'Add a client under People first.'}</p>}
        </section>
  );
  const rules = service.compliance?.rules ?? [];
  const tabs = TABS.filter(([t]) => t !== 'rules' || rules.length);
  const tab = tabs.find(([t]) => t === sp.tab)?.[0] ?? 'docs';
  const i = tabs.findIndex(([t]) => t === tab);
  const required = service.documents.filter((d) => d.required);
  const optional = service.documents.filter((d) => !d.required);
  const href = (t: string): string => `/services/${encodeURIComponent(service.id)}?tab=${t}${sp.student ? `&student=${encodeURIComponent(sp.student)}` : ''}`;
  const start = <ActionButton method="POST" path="/cases" body={{ serviceId: service.id }} label="Start the process" variant="primary" arrow href="/cases/{id}" />;
  const docRow = (d: ServiceDetail['documents'][number]) => (
    <div className="item" key={d.key}>
      <div className="info"><span className="tile t-a"><Icon name="file" /></span><div><h3>{d.name}</h3><p className="muted">{d.note}</p></div></div>
      <div className="actions"><span className={`tag ${d.required ? 'bad' : ''}`}>{d.required ? 'Required' : 'If it applies'}</span></div>
    </div>
  );
  return (
    <>
      <Link className="link" href={`/services?country=${service.country.id}`}><Icon name="back" size={16} /> All services</Link>
      <section className="hero">
        <div className="hero-main">
          <div className="row" style={{ justifyContent: 'flex-start' }}>
            <span className="tile"><Icon name={metaOf(service.base)[0]} /></span>
            <span className="tag">{service.country.name}</span>
            {service.employerLed ? <span className="tag">Employer</span> : null}
          </div>
          <h1>{service.name}</h1>
          <p>{service.who}</p>
          <div className="steps">{STAGES.map((name, n) => <span className="step" key={name}><b>{n + 1}</b>{name}</span>)}</div>
        </div>
        <div className="hero-side">
          <Ring percent={0} />
          <span style={{ color: '#C9D2E3' }}>0 of {required.length} required documents</span>
          {isClient ? start : <span className="tag">Not started</span>}
          {isClient ? <AskAssistant className="btn onnavy" label="Ask about this service" question={`Tell me about ${service.name} for ${service.country.name}`} /> : null}
        </div>
      </section>
      <Next action={isClient ? <ActionButton method="POST" path="/cases" body={{ serviceId: service.id }} label="Start the process" variant="navy" small arrow href="/cases/{id}" /> : undefined}>
        {isClient ? 'Review the checklist and forms, then start the process.' : staff || isAgent ? 'Review the checklist and forms, then start the application below.' : 'This is what a client sees before starting.'}
      </Next>
      {isAgent ? startFor : null}
      <section className="card" id="fees">
        <div className="row">
          <h2>Fees</h2>
          <span className="tag">{fee.source === 'agency' ? 'Set by the agency' : fee.source === 'catalogue' ? 'Official government fee' : 'No fee set'}</span>
        </div>
        {fee.total > 0 ? (
          <>
            <div className="frow"><span>Government fee{fee.note ? <small className="muted">{fee.note}</small> : null}</span><span /><strong style={{ justifySelf: 'end' }}>{money(fee.government, fee.currency)}</strong></div>
            <div className="frow"><span>Processing fee</span><span /><strong style={{ justifySelf: 'end' }}>{money(fee.processing, fee.currency)}</strong></div>
            <div className="frow"><span>Total, paid before submitting</span><span /><strong style={{ justifySelf: 'end' }}>{money(fee.total, fee.currency)}</strong></div>
          </>
        ) : <p className="muted">{staff ? 'No fee is set for this service, so clients submit without paying. Set the fees below.' : 'There is no fee to pay here for this service.'}</p>}
        {staff ? (
          <div className="fgroup">
            <p className="sub" style={{ padding: 0 }}>Set the fees</p>
            <ApiForm key={`${fee.currency}-${fee.government}-${fee.processing}`} method="PUT" path={`/fees/${encodeURIComponent(service.id)}`} submitLabel="Save fees" success="Fees saved." primary={false}
              fields={[
                { name: 'currency', label: 'Currency', type: 'select', required: true, defaultValue: fee.currency, options: ['CAD', 'USD', 'AUD', 'GBP', 'EUR', 'AED', 'INR'].map((c) => ({ value: c, label: c })) },
                { name: 'governmentAmount', label: 'Government fee', numeric: true, required: true, defaultValue: amount(fee.government), hint: 'Check the current figure on the authority’s website.' },
                { name: 'processingAmount', label: 'Processing fee', numeric: true, required: true, defaultValue: amount(fee.processing), hint: 'What a student who comes directly pays you.' },
                { name: 'agentProcessingAmount', label: 'Agent processing fee', numeric: true, defaultValue: fee.agentProcessing === null ? '' : amount(fee.agentProcessing), hint: 'For applications that come through an agent. Leave empty to charge the same.' },
              ]} />
          </div>
        ) : null}
      </section>
      {staff ? startFor : null}
      <section className="card">
        <div className="tabs" role="tablist">
          <Link role="tab" aria-selected={tab === 'docs'} href={href('docs')}>Documents ({service.documents.length})</Link>
          <Link role="tab" aria-selected={tab === 'forms'} href={href('forms')}>Application forms ({service.forms.length})</Link>
          {rules.length ? <Link role="tab" aria-selected={tab === 'rules'} href={href('rules')}>Visa conditions ({rules.length})</Link> : null}
        </div>
        <div role="tabpanel">
          {tab === 'docs' ? (
            <>
              {required.map(docRow)}
              {optional.length ? <><p className="sub">If it applies to you</p>{optional.map(docRow)}</> : null}
            </>
          ) : tab === 'forms' ? (
            <>
              <Next>{service.forms.length ? 'Start the process to fill the forms. Answers you give once are reused on every form.' : 'No fixed government form. This request is made in writing or through the online account.'}</Next>
              {service.forms.map((f) => (
                <div className="item" key={f.code}>
                  <div className="info"><span className="code">{f.code}</span><div><h3>{f.title}</h3><p className="muted">{f.authority}</p></div></div>
                  <div className="actions"><span className="tag">{BY[f.filledBy] ?? f.filledBy}</span>{f.officialUrl ? <a href={f.officialUrl} target="_blank" rel="noopener noreferrer">Official form ↗</a> : null}</div>
                </div>
              ))}
            </>
          ) : (
            <>
              <p className="muted" style={{ marginBottom: 14 }}>Conditions to keep once the visa is granted. Breaking one can end the status.</p>
              <div className="grid">{rules.map((r) => <RuleCard key={r.title} rule={r} />)}</div>
            </>
          )}
        </div>
        <div className="stepnav">
          {i > 0 ? <Link className="btn ghost" href={href(tabs[i - 1]![0])}><Icon name="back" size={16} /> Back: {tabs[i - 1]![1]}</Link> : <span />}
          <span className="muted">Start the process to upload documents and fill the forms.</span>
          {i < tabs.length - 1 ? <Link className="btn" href={href(tabs[i + 1]![0])}>Next: {tabs[i + 1]![1]} <Icon name="arrow" size={16} /></Link> : <Link className="btn ghost" href={`/services?country=${service.country.id}`}>All services</Link>}
        </div>
      </section>
      <p className="muted">Baseline checklist. The official portal or mission issues the definitive list, and requirements vary by nationality and office. A licensed reviewer confirms the final list and the current edition of each form.</p>
    </>
  );
}
