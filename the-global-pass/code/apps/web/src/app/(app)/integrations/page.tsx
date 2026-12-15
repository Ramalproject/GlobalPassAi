import type { Metadata } from 'next';
import { ActionButton } from '@/components/actions';
import { ApiForm } from '@/components/api-form';
import { formatDate } from '@/components/ui';
import { api } from '@/lib/api';
import { SCOPES, type ApiKeyRow, type Me, type OAuthClientRow, type TenantView } from '@/lib/types';

export const metadata: Metadata = { title: 'Integrations' };

const SCOPE_OPTIONS = SCOPES.map((s) => ({ value: s, label: s }));
const DEFAULT_SCOPES = ['catalog:read', 'clients:write', 'cases:read', 'cases:write'];

export default async function IntegrationsPage() {
  const [me, tenant, keys, clients] = await Promise.all([api<Me>('/auth/me'), api<TenantView>('/tenant'), api<ApiKeyRow[]>('/integrations/api-keys'), api<OAuthClientRow[]>('/integrations/oauth-clients')]);
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
  const owner = me.user.role === 'superadmin';
  return (
    <>
      <div className="row">
        <header><h1>Integrations</h1><p className="muted">Connect your CRM with an API key or OAuth 2.0, and let your team sign in with your identity provider.</p></header>
        <a className="btn ghost" href={`${apiUrl}/docs`} target="_blank" rel="noopener noreferrer">API reference ↗</a>
      </div>

      <section className="card" aria-labelledby="keys">
        <h2 id="keys">API keys</h2>
        <p className="muted">Send the key in the <span className="code">X-API-Key</span> header. Best for a single server-to-server connection.</p>
        {keys.length ? keys.map((k) => (
          <div className="item" key={k.id}>
            <div className="info"><span className="code">{k.prefix}_…</span><div><h3>{k.name}</h3><p className="muted">{k.scopes.join(', ')} · last used {formatDate(k.lastUsedAt)} · expires {k.expiresAt ? formatDate(k.expiresAt) : 'never'}</p></div></div>
            <div className="actions">{k.revokedAt ? <span className="tag bad">Revoked</span> : <ActionButton method="DELETE" path={`/integrations/api-keys/${k.id}`} label="Revoke" confirm="Confirm revoke" />}</div>
          </div>
        )) : <p className="muted">No API keys yet.</p>}
        <div className="fgroup">
          <p className="sub" style={{ padding: '0 0 10px' }}>Create an API key</p>
          <ApiForm method="POST" path="/integrations/api-keys" submitLabel="Create key" reveal={{ key: 'key', label: 'Your new API key.' }}
            fields={[
              { name: 'name', label: 'Name', required: true, minLength: 2, maxLength: 120, hint: 'For example the system that will use it.' },
              { name: 'expiresAt', label: 'Expires on', type: 'date', hint: 'Optional.' },
              { name: 'scopes', label: 'Scopes', type: 'checks', required: true, options: SCOPE_OPTIONS, defaultValue: DEFAULT_SCOPES, hint: 'Give only what the integration needs.' },
            ]} />
        </div>
      </section>

      <section className="card" aria-labelledby="oauth">
        <h2 id="oauth">OAuth 2.0 clients</h2>
        <p className="muted">Client-credentials grant. Exchange the id and secret at <span className="code">POST {apiUrl}/v1/oauth/token</span> for a short-lived bearer token.</p>
        {clients.length ? clients.map((c) => (
          <div className="item" key={c.id}>
            <div className="info"><div><h3>{c.name}</h3><p className="muted">{c.clientId} · {c.scopes.join(', ')} · last used {formatDate(c.lastUsedAt)}</p></div></div>
            <div className="actions">{c.revokedAt ? <span className="tag bad">Revoked</span> : <ActionButton method="DELETE" path={`/integrations/oauth-clients/${c.id}`} label="Revoke" confirm="Confirm revoke" />}</div>
          </div>
        )) : <p className="muted">No OAuth clients yet.</p>}
        <div className="fgroup">
          <p className="sub" style={{ padding: '0 0 10px' }}>Create an OAuth client</p>
          <ApiForm method="POST" path="/integrations/oauth-clients" submitLabel="Create client" reveal={{ key: 'clientSecret', label: 'Your new client secret.', also: { key: 'clientId', label: 'Client id' } }}
            fields={[
              { name: 'name', label: 'Name', required: true, wide: true, minLength: 2, maxLength: 120 },
              { name: 'scopes', label: 'Scopes', type: 'checks', required: true, options: SCOPE_OPTIONS, defaultValue: DEFAULT_SCOPES },
            ]} />
        </div>
      </section>

      <section className="card" aria-labelledby="sso">
        <div className="row"><h2 id="sso">Single sign-on (OpenID Connect)</h2><span className={`tag ${tenant.sso?.enabled ? 'ok' : ''}`}>{tenant.sso ? (tenant.sso.enabled ? 'Connected' : 'Disabled') : 'Not connected'}</span></div>
        <p className="muted">Works with Microsoft Entra ID, Google Workspace, Okta and any other OpenID Connect provider. Register this redirect address with the provider:</p>
        <p><span className="code" style={{ whiteSpace: 'normal', wordBreak: 'break-all' }}>{apiUrl}/v1/auth/sso/{tenant.slug}/callback</span></p>
        {owner ? (
          <>
            <ApiForm method="PUT" path="/tenant/sso" submitLabel={tenant.sso ? 'Update connection' : 'Connect'} success="Saved."
              fields={[
                { name: 'issuer', label: 'Issuer URL', type: 'url', required: true, wide: true, defaultValue: tenant.sso?.issuer, hint: 'Exactly as in the provider’s discovery document, starting with https://' },
                { name: 'clientId', label: 'Client ID', required: true, defaultValue: tenant.sso?.clientId },
                { name: 'clientSecret', label: 'Client secret', type: 'password', required: true, maxLength: 512, autoComplete: 'off', hint: 'Stored encrypted. Enter it again to change anything.' },
                { name: 'allowedDomains', label: 'Allowed email domains', type: 'list', required: true, defaultValue: tenant.sso?.allowedDomains, hint: 'Separate with commas. Only these domains can sign in.' },
                { name: 'defaultRole', label: 'Role of a new person', type: 'select', required: true, defaultValue: tenant.sso?.defaultRole ?? 'client', options: [{ value: 'client', label: 'Client' }, { value: 'lawyer', label: 'Lawyer' }, { value: 'admin', label: 'Admin' }] },
              ]} />
            {tenant.sso ? <div><ActionButton method="DELETE" path="/tenant/sso" label="Remove connection" confirm="Confirm remove" /></div> : null}
          </>
        ) : <p className="muted">Only the owner can change the single sign-on connection.{tenant.sso ? ` Issuer: ${tenant.sso.issuer}` : ''}</p>}
      </section>
    </>
  );
}
