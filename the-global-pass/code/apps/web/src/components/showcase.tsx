import { Flag, Ring } from './icons';

export type Audience = 'student' | 'lawyer' | 'agency';

const COPY: Record<Audience, { title: string; text: string }> = {
  student: { title: 'Know your next step, every day.', text: 'One checklist, forms laid out the way each country asks, and a clear view of who has your application.' },
  lawyer: { title: 'Complete files, ready to review.', text: 'A case reaches you only when documents, forms and consent are done, and only for the country you are licensed in.' },
  agency: { title: 'Every client, every destination.', text: 'See what is waiting, what is filed and where a lawyer is missing. Connect your CRM with an API key or OAuth 2.0.' },
};
const DESTINATIONS = [['CA', 'Canada'], ['US', 'United States'], ['AU', 'Australia'], ['GB', 'United Kingdom'], ['DE', 'Germany'], ['AE', 'United Arab Emirates']] as const;

const Steps = ({ done }: { done: number }) => (
  <ol className="hstep">{Array.from({ length: 9 }, (_, n) => <li key={n} className={n < done ? 'done' : n === done ? 'now' : ''}><b /></li>)}</ol>
);

function Student() {
  return (
    <>
      <div className="shot dark left">
        <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
          <div style={{ display: 'grid', gap: 8 }}>
            <span className="tag" style={{ justifySelf: 'start' }}>Next step</span>
            <h3 style={{ fontSize: 18 }}>Upload your passport</h3>
            <p style={{ fontSize: 13 }}>Required by 2 open cases. One upload covers both.</p>
            <span className="mini amber" style={{ justifySelf: 'start' }}>Go to checklist →</span>
          </div>
          <Ring percent={60} />
        </div>
      </div>
      <div className="shot right">
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <div className="q" style={{ padding: 0 }}><div className="info"><Flag id="CA" /><div><strong>Study permit</strong><small>Canada · Step 5 of 9: Legal review</small></div></div></div>
          <span className="tag ok">In legal review</span>
        </div>
        <Steps done={4} />
      </div>
      <div className="shot left">
        <div className="q" style={{ padding: 0 }}>
          <div className="info"><span className="av">PN</span><div><strong>Priya Nair asked you a question</strong><small>Please confirm the city where you will give biometrics.</small></div></div>
          <span className="tag unread">Unread</span>
        </div>
      </div>
    </>
  );
}

function Lawyer() {
  const rows = [['CA', 'Study permit', 'Alex Sample · consent signed', true], ['CA', 'Visitor visa', 'Maya Sample · consent signed', false], ['CA', 'Post-graduation work permit', 'Ravi Sample · consent signed', false]] as const;
  return (
    <>
      <div className="shot">
        <div className="row"><h3>Review queue · 3</h3><span className="tag ok">Canada</span></div>
        {rows.map(([id, service, sub, first]) => (
          <div className="q" key={service}>
            <div className="info"><Flag id={id} /><div><strong>{service}</strong><small>{sub}</small></div></div>
            {first ? <span className="mini">Approve and file</span> : <span className="tag warn">To review</span>}
          </div>
        ))}
      </div>
      <div className="shot right">
        <div className="q" style={{ padding: 0 }}>
          <div className="info"><span className="av">AS</span><div><strong>Consent given: contact the college</strong><small>Signed by Alex Sample · recorded on the timeline</small></div></div>
          <span className="tag ok">Given</span>
        </div>
      </div>
    </>
  );
}

function Agency() {
  return (
    <>
      <div className="shot">
        <div className="row"><h3>Team dashboard</h3><span className="tag">Today</span></div>
        <div className="tiles">
          <div><strong>3</strong><span>Waiting for review</span></div>
          <div><strong>12</strong><span>In preparation</span></div>
          <div><strong>28</strong><span>Filed</span></div>
          <div><strong>4/6</strong><span>Countries covered</span></div>
        </div>
      </div>
      <div className="shot right">
        <div className="q"><div className="info"><span className="code">fvk_1a2b…</span><div><strong>CRM connection</strong><small>cases:read · cases:write · clients:write</small></div></div><span className="tag ok">Active</span></div>
        <div className="q"><div className="info"><span className="av">ID</span><div><strong>Single sign-on</strong><small>OpenID Connect · your own identity provider</small></div></div><span className="tag ok">Connected</span></div>
      </div>
    </>
  );
}

/** The right-hand panel of the sign-in and registration pages. Sample screens with invented data, labelled as such. */
export function Showcase({ audience }: { audience: Audience }) {
  const copy = COPY[audience];
  return (
    <aside className="auth2-side" aria-label="About The Global Pass">
      <div>
        <p className="eyebrow">The Global Pass</p>
        <h2>{copy.title}</h2>
        <p style={{ color: '#C9D2E3', fontSize: 15, marginTop: 12, maxWidth: 520 }}>{copy.text}</p>
      </div>
      <div>
        {/* The key replays the entrance when the audience changes. */}
        <div className="stage" key={audience} aria-hidden="true">
          {audience === 'student' ? <Student /> : audience === 'lawyer' ? <Lawyer /> : <Agency />}
        </div>
        <p className="sample" style={{ marginTop: 12 }}>Sample screens with invented data.</p>
      </div>
      <div className="proof">
        <div className="dests">{DESTINATIONS.map(([id, name]) => <span key={id} title={name}><Flag id={id} /><span className="sr">{name}</span></span>)}</div>
        <dl>
          <div><dt>6</dt><dd>destinations</dd></div>
          <div><dt>124</dt><dd>services</dd></div>
          <div><dt>88</dt><dd>forms</dd></div>
        </dl>
      </div>
    </aside>
  );
}
