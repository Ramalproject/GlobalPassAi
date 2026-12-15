import raw from './data/emails.json';

/**
 * The portal's emails. Each one is a fixed template with named slots in {curly brackets}.
 * renderEmail fills the slots and returns the subject, a plain-text body and an HTML body
 * built from tables and inline styles, which is what email programs display reliably.
 */
export type EmailId =
  | 'welcome' | 'account_created_by_agent' | 'agent_registration_received' | 'agent_approved' | 'lawyer_registration_received' | 'lawyer_approved' | 'password_reset'
  | 'application_started' | 'reminder_items' | 'consent_needed' | 'payment_receipt' | 'application_submitted' | 'changes_requested' | 'new_message' | 'application_filed' | 'decision_received'
  | 'document_rejected' | 'documents_verified' | 'issuer_request' | 'issuer_reminder' | 'issuer_answered'
  | 'case_assigned' | 'ready_for_review' | 'agent_update' | 'registration_to_approve' | 'conversation_waiting';

export interface EmailTemplate {
  id: EmailId; group: string; name: string; to: string; when: string;
  subject: string; headline: string; lead: string;
  /** Position on the Checklist, Legal review, Filed, Decision strip, or null for no strip. */
  stage: number | null;
  body: string[]; button: string | null; audience: 'user' | 'issuer';
}
export interface RenderedEmail { subject: string; text: string; html: string }
export interface EmailOptions { link?: string; logoUrl?: string; brand?: string }

export const EMAIL_TEMPLATES = raw as unknown as EmailTemplate[];
const byId = new Map(EMAIL_TEMPLATES.map((t) => [t.id, t]));
export const emailTemplate = (id: EmailId): EmailTemplate => byId.get(id)!;

const EMAIL_STAGES = ['Checklist', 'Legal review', 'Filed', 'Decision'];
const FACT = /^[A-Z][A-Za-z ]{2,28}: /;
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Values come from people (names, notes). They are cut to a sane length and never carry line breaks into a header. */
const clean = (v: string | number | null | undefined): string => String(v ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, 600);

type Block = { kind: 'p'; text: string } | { kind: 'facts'; rows: [string, string][] };

/** Fills the slots of one template. A slot without a value is left out, and a line that ends up empty is dropped. */
export function renderEmail(id: EmailId, vars: Record<string, string | number | null | undefined>, opts: EmailOptions = {}): RenderedEmail {
  const t = emailTemplate(id);
  if (!t) throw new Error(`Unknown email template: ${id}`);
  const brand = opts.brand ?? 'The Global Pass';
  const fill = (s: string): string => s.replace(/\{([^}]+)\}/g, (_, k: string) => clean(vars[k])).replace(/[ \t]{2,}/g, ' ').replace(/ +([.,;:])/g, '$1').trim();
  const blocks: Block[] = [];
  for (const b of t.body) {
    const lines = b.split('\n');
    if (lines.every((l) => FACT.test(l))) {
      const rows = lines.map((l): [string, string] => { const i = l.indexOf(': '); return [l.slice(0, i), fill(l.slice(i + 2))]; }).filter(([, v]) => v && v !== 'on');
      if (rows.length) blocks.push({ kind: 'facts', rows });
    } else { const text = fill(b); if (text && !/^[^A-Za-z0-9]*$/.test(text)) blocks.push({ kind: 'p', text }); }
  }
  const subject = fill(t.subject).replace(/\s+/g, ' ').slice(0, 180);
  const headline = fill(t.headline), lead = fill(t.lead).replace(/^[\s·]+|[\s·]+$/g, '');
  const footer = t.audience === 'issuer'
    ? `You are receiving this email because a client of ${brand} named you as the issuer of a document.`
    : `You are receiving this email because you have an account with ${brand}. Please do not reply with documents: upload them in the portal.`;

  const text = [
    ...blocks.map((b) => (b.kind === 'p' ? b.text : b.rows.map(([k, v]) => `${k}: ${v}`).join('\n'))),
    ...(t.button && opts.link ? [`${t.button}: ${opts.link}`] : []),
    `${brand} team`, footer,
  ].join('\n\n');

  const F = "font-family:'DM Sans','Segoe UI',Helvetica,Arial,sans-serif";
  const steps = t.stage === null ? '' : `<tr><td style="padding:16px 0 0;${F};font-size:12px;color:#8E9AB5">${EMAIL_STAGES.map((s, i) =>
    `<span style="white-space:nowrap;${i === t.stage ? 'color:#ffffff;font-weight:700' : i < t.stage! ? 'color:#C9D2E3' : ''}"><span style="display:inline-block;width:20px;height:20px;line-height:20px;border-radius:10px;text-align:center;font-size:11px;font-weight:700;background:${i === t.stage ? '#FF9505' : i < t.stage! ? '#25CF94' : '#26304A'};color:${i <= t.stage! ? '#161C2D' : '#C9D2E3'}">${i < t.stage! ? '&#10003;' : i + 1}</span>&nbsp;${s}</span>`).join(' &nbsp;&nbsp; ')}</td></tr>`;
  const body = blocks.map((b) => b.kind === 'p'
    ? `<p style="margin:0 0 14px;${F};font-size:15px;line-height:24px;color:#161C2D">${esc(b.text)}</p>`
    : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 16px;background:#F4F6FA;border-radius:12px">${b.rows.map(([k, v], i) =>
      `<tr><td style="padding:10px 16px;${i ? 'border-top:1px solid #E4E8F0;' : ''}${F};font-size:13px;color:#4A5568;width:42%">${esc(k)}</td><td style="padding:10px 16px;${i ? 'border-top:1px solid #E4E8F0;' : ''}${F};font-size:13px;font-weight:700;color:#161C2D">${esc(v)}</td></tr>`).join('')}</table>`).join('');
  const button = t.button && opts.link
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 4px"><tr><td bgcolor="#FF9505" style="border-radius:10px;background:#FF9505;background-image:linear-gradient(135deg,#FFC400,#FF7A00)"><a href="${esc(opts.link)}" style="display:inline-block;padding:13px 24px;${F};font-size:15px;font-weight:700;color:#161C2D;text-decoration:none">${esc(t.button)} &rarr;</a></td></tr></table>` : '';
  const logo = opts.logoUrl
    ? `<img src="${esc(opts.logoUrl)}" width="165" height="34" alt="${esc(brand)}" style="display:block;border:0;height:34px;width:165px">`
    : `<span style="${F};font-size:20px;font-weight:700;color:#161C2D">${esc(brand)}</span>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#F4F6FA">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F6FA"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #E4E8F0;border-radius:16px">
<tr><td style="padding:22px 32px 16px">${logo}</td></tr>
<tr><td style="padding:0 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#161C2D;border-radius:14px"><tr><td style="padding:28px 28px 26px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="${F};font-size:25px;line-height:30px;font-weight:700;color:#ffffff">${esc(headline)}</td></tr>
${lead ? `<tr><td style="padding:6px 0 0;${F};font-size:14px;line-height:20px;color:#C9D2E3">${esc(lead)}</td></tr>` : ''}${steps}</table></td></tr></table></td></tr>
<tr><td style="padding:26px 32px 24px">${body}${button}<p style="margin:18px 0 0;${F};font-size:15px;line-height:24px;color:#4A5568">${esc(brand)} team</p></td></tr>
<tr><td style="padding:16px 32px;background:#F4F6FA;border-top:1px solid #E4E8F0;border-radius:0 0 16px 16px;${F};font-size:12px;line-height:18px;color:#6B7486"><strong style="color:#161C2D">${esc(brand)}</strong> &middot; Experiences Simplified<br>${esc(footer)}</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}
