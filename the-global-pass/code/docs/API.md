# Firmli Visa API

Base URL: `{API_URL}/v1` (local: `http://localhost:4000/v1`). JSON in, JSON out, UTF-8.

- Interactive reference (Swagger UI): `{API_URL}/docs`
- OpenAPI 3 document: `{API_URL}/docs/openapi.json`, or run `pnpm api:openapi` to write `docs/openapi.json`

This page is the written reference. The OpenAPI document is generated from the code and is the source of truth for field-level detail.

## 1. Authentication

The credential decides the tenant. No request names a tenant in its path or body.

| Who | How | Header |
|---|---|---|
| A person | Password or single sign-on → access token (15 min) + refresh token (30 days, rotating) | `Authorization: Bearer <accessToken>` |
| Another CRM, simple | API key created under Integrations | `X-API-Key: fvk_...` |
| Another CRM, OAuth 2.0 | Client credentials → access token (15 min) | `Authorization: Bearer <access_token>` |

### 1.1 Password

```bash
curl -X POST $API/v1/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"superadmin@example.com","password":"demo-password-123"}'
```
```json
{ "accessToken": "eyJ...", "refreshToken": "k3J...", "tokenType": "Bearer", "expiresIn": 900 }
```

Refresh (the old refresh token stops working; store the new one):

```bash
curl -X POST $API/v1/auth/refresh -H 'Content-Type: application/json' -d '{"refreshToken":"k3J..."}'
```

Using a refresh token a second time, later than 10 seconds after its first use, signs the whole session out.

### 1.2 Single sign-on (OpenID Connect)

1. The owner connects the provider: `PUT /v1/tenant/sso` (section 6).
2. Register this redirect address with the provider: `{API_URL}/v1/auth/sso/{tenantSlug}/callback`.
3. Send the browser to `GET /v1/auth/sso/{tenantSlug}/start?redirect=/dashboard`.
4. After the provider, the API redirects to `{WEB_URL}/api/session/sso?code=...&next=...`. The code is single-use, valid for 60 seconds, and is exchanged with `POST /v1/auth/refresh`.

A person who signs in for the first time is created with the connection's default role, if their email domain is on the allow-list.

### 1.3 API key

```bash
curl $API/v1/cases -H 'X-API-Key: fvk_1a2b3c4d5e6f_Zk9...'
```

Create under **Integrations** in the web app or with `POST /v1/integrations/api-keys`. The key is shown once.

### 1.4 OAuth 2.0 client credentials

```bash
curl -X POST $API/v1/oauth/token -u "$CLIENT_ID:$CLIENT_SECRET" -d 'grant_type=client_credentials' -d 'scope=cases:read cases:write'
```
```json
{ "access_token": "eyJ...", "token_type": "Bearer", "expires_in": 900, "scope": "cases:read cases:write" }
```

`client_id` and `client_secret` may be sent in the body instead of HTTP Basic. Bodies may be `application/x-www-form-urlencoded` or JSON. Leave `scope` out to get every scope of the client. There is no refresh token: ask for a new token when it expires.

### 1.5 Scopes

| Scope | Allows |
|---|---|
| `catalog:read` | Countries, services, document checklists, forms |
| `clients:write` | Create clients |
| `cases:read` | List and read cases, forms, timeline |
| `cases:write` | Create cases, save answers, save or skip forms, submit, request changes |
| `documents:read` | Download documents |
| `documents:write` | Upload and remove documents |
| `messages:read` | Read messages, mark them read |
| `messages:write` | Ask and answer questions, request consents |

Not available to API keys or OAuth clients: user, lawyer, tenant and integration management, signing consents, marking a case as filed.

### 1.6 Roles

| Role | Sees | Typical actions |
|---|---|---|
| `owner` | The whole agency | Everything, including single sign-on |
| `admin` | The whole agency | People, lawyers, integrations, cases |
| `lawyer` | Cases of their own country | Review, request changes, file, messages |
| `client` | Their own cases | Documents, forms, consent, submit, messages |

## 2. Conventions

**Errors**

```json
{ "statusCode": 422, "error": "Unprocessable Entity", "message": "The application is not complete.", "requestId": "0b7c...", "details": { "documentsMissing": ["passport"], "formsIncomplete": ["IMM 1294"], "consentSigned": false } }
```

`message` is a string, or a list of strings for validation errors. `details` is present only when there is something machine-readable to add.

| Status | Meaning |
|---|---|
| 400 | The request is malformed or a value is not allowed |
| 401 | Missing, invalid or expired credential |
| 403 | The role or scope does not allow this |
| 404 | Not found, or not visible to the caller |
| 409 | Conflicts with the current state (duplicate, already submitted, changed by someone else) |
| 413 / 415 | Upload too large / wrong file type |
| 422 | Understood, but incomplete or invalid in content |
| 429 | Rate limit; see the `Retry-After` header |

**Other rules**
- Ids are UUIDs. Times are ISO 8601 in UTC.
- Unknown JSON properties are rejected with 400.
- Lists are paged with `page` (from 1) and `pageSize` (1 to 100, default 25) and return `{ items, page, pageSize, total }`.
- Every response carries `X-Request-Id`. You may send your own (8 to 64 letters, digits, `-` or `_`).
- Rate limits: 300 requests a minute per address; 10 a minute on `/auth/*` credential routes and `/oauth/token`.
- Form codes contain spaces (`IMM 1294`): percent-encode them in paths (`IMM%201294`).

## 3. Endpoints

`U` = signed-in user (roles in brackets; none = any role). `M` = API key or OAuth client with the scope shown.

### Authentication

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/auth/register` | public | Create an agency and its owner. Body: `tenantName`, `tenantSlug`, `name`, `email`, `password` (12+). Returns a token pair |
| POST | `/auth/signup` | public | Join an existing agency. Body: `tenant`, `role` (`client` or `lawyer`), `name`, `email`, `password` (12+). A client gets a token pair; a lawyer gets `{ "pending": true }` until the agency enables the account |
| POST | `/auth/login` | public | Body: `tenant`, `email`, `password`. Returns a token pair |
| POST | `/auth/refresh` | public | Body: `refreshToken`. Returns a new token pair |
| POST | `/auth/logout` | public | Body: `refreshToken`. Ends the session. 204 |
| GET | `/auth/me` | U | The user, their agency and, for a lawyer, their country |
| GET | `/auth/sso/{tenant}/start` | public | Redirects to the identity provider |
| GET | `/auth/sso/{tenant}/callback` | public | Called by the identity provider |
| POST | `/oauth/token` | client credentials | OAuth 2.0 token |

### Catalogue

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/catalog/countries` | U, M `catalog:read` | Countries, their categories and who may file there |
| GET | `/catalog/services?countryId=&category=&q=` | U, M `catalog:read` | Services |
| GET | `/catalog/services/{id}` | U, M `catalog:read` | Checklist, forms and after-approval rules of one service |
| GET | `/catalog/compliance/{countryId}` | U, M `catalog:read` | After-approval rules of a country, grouped by who they apply to |
| GET | `/catalog/forms` | U, M `catalog:read` | Every form, with its authority and official page |

### Cases

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/cases?status=&countryId=&clientId=&externalRef=&page=&pageSize=` | U, M `cases:read` | Cases the caller may see |
| POST | `/cases` | U [owner, admin, client], M `cases:write` | Start an application. Body: `serviceId`, `clientId` (not for clients), `externalRef` |
| GET | `/cases/{id}` | U, M `cases:read` | The whole case: documents, forms, consent, lawyer, steps, readiness |
| GET | `/cases/{id}/timeline` | U, M `cases:read` | Events, newest first |
| POST | `/cases/{id}/submit` | U [client, admin, owner], M `cases:write` | Send to the lawyer. 422 with what is missing if incomplete |
| POST | `/cases/{id}/request-changes` | U [lawyer, admin, owner], M `cases:write` | Send back to the client |
| POST | `/cases/{id}/file` | U [lawyer, admin, owner] | Mark as filed with the authority |
| PUT | `/cases/{id}/consent` | U [client] | Sign. Body: `signedName`, `accepted: true` |
| DELETE | `/cases/{id}/consent` | U [client] | Withdraw, before submission |

Status values: `draft`, `in_review`, `changes_requested`, `filed`.

### Documents

| Method | Path | Access | Purpose |
|---|---|---|---|
| PUT | `/cases/{id}/documents/{docKey}` | U [client, admin, owner], M `documents:write` | Upload or replace. `multipart/form-data`, field `file`. PDF, JPEG, PNG or WebP, up to 15 MB |
| GET | `/cases/{id}/documents/{docKey}/file?inline=1` | U, M `documents:read` | The file. Attachment by default |
| DELETE | `/cases/{id}/documents/{docKey}` | U [client, admin, owner], M `documents:write` | Remove |

`docKey` comes from the case's `documents[].key`.

### Forms

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/cases/{id}/forms/{code}` | U, M `cases:read` | Sections, fields, current answers, previous and next form |
| PUT | `/cases/{id}/forms/{code}/answers` | U [client, admin, owner], M `cases:write` | Body: `{ "answers": { "<fieldKey>": "<value>" } }`. Empty string clears. 1 to 200 answers |
| POST | `/cases/{id}/forms/{code}/save` | U [client, admin, owner], M `cases:write` | Mark the form as complete. 422 lists missing required answers |
| PUT | `/cases/{id}/forms/{code}/skip` | U [client, admin, owner], M `cases:write` | Body: `{ "skipped": true }` for a form that does not apply |

Field types: `text`, `area`, `date` (`YYYY-MM-DD`), `yn` (`Yes` or `No`), `sel:` (one of `options`). Changing an answer after saving un-saves the form until it is saved again.

### Messages

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/cases/{id}/messages` | U, M `messages:read` | Questions and consent requests with read state |
| POST | `/cases/{id}/messages` | U, M `messages:write` | Body: `kind` (`question` or `consent`), `text`, `title` (consent only). Only the lawyer side can request a consent |
| POST | `/cases/{id}/messages/read` | U, M `messages:read` | Mark everything addressed to the caller as read |
| POST | `/cases/{id}/messages/{messageId}/reply` | U, M `messages:write` | Body: `reply` |
| POST | `/cases/{id}/messages/{messageId}/grant` | U [client] | Body: `signedName`, `accepted: true` |
| POST | `/cases/{id}/messages/{messageId}/decline` | U [client] | Decline a consent request |

### People and lawyers

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/users?role=` | U [owner, admin] | People of the agency |
| POST | `/users` | U [owner, admin], M `clients:write` (clients only) | Body: `name`, `email`, `role`, `password` (optional) |
| PATCH | `/users/{id}` | U [owner, admin] | Body: `name`, `status` (`active` or `disabled`) |
| GET | `/lawyers?countryId=` | U [owner, admin, lawyer] | Lawyers of the agency |
| PUT | `/lawyers` | U [owner, admin] | Body: `userId`, `countryId`, `roleIndex`, `licenceNumber`, `practiceAreas`, `active` |
| DELETE | `/lawyers/{id}` | U [owner, admin] | Deactivate. 204 |

`roleIndex` is the position of the licensed role in `GET /catalog/countries` → `agents.roles`. Only roles with `tier: "file"` are accepted.

### Agency and integrations

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/tenant` | U [owner, admin] | Agency and its single sign-on connection (never the secret) |
| PUT | `/tenant/sso` | U [owner] | Body: `issuer` (https), `clientId`, `clientSecret`, `allowedDomains` (1+), `defaultRole`, `enabled` |
| DELETE | `/tenant/sso` | U [owner] | 204 |
| GET | `/integrations/api-keys` | U [owner, admin] | Keys, without secrets |
| POST | `/integrations/api-keys` | U [owner, admin] | Body: `name`, `scopes`, `expiresAt` (optional). Response includes `key` once |
| DELETE | `/integrations/api-keys/{id}` | U [owner, admin] | Revoke. 204 |
| GET | `/integrations/oauth-clients` | U [owner, admin] | Clients, without secrets |
| POST | `/integrations/oauth-clients` | U [owner, admin] | Body: `name`, `scopes`. Response includes `clientSecret` once |
| DELETE | `/integrations/oauth-clients/{id}` | U [owner, admin] | Revoke. 204 |
| GET | `/health` | public | `{ "status": "ok" }` when the database answers |

## 4. Connecting another CRM: a full run

```bash
API=http://localhost:4000
KEY='fvk_...'            # scopes: catalog:read clients:write cases:read cases:write documents:write
H="X-API-Key: $KEY"

# 1. Find the service
curl -s "$API/v1/catalog/services?countryId=CA&q=study" -H "$H"

# 2. Create the client (the person can later sign in through single sign-on or a password set by an admin)
CLIENT=$(curl -s -X POST $API/v1/users -H "$H" -H 'Content-Type: application/json' \
  -d '{"name":"Alex Sample","email":"alex@example.com","role":"client"}' | jq -r .id)

# 3. Start the application, tagged with the CRM's own lead id
CASE=$(curl -s -X POST $API/v1/cases -H "$H" -H 'Content-Type: application/json' \
  -d "{\"serviceId\":\"study\",\"clientId\":\"$CLIENT\",\"externalRef\":\"lead-4821\"}" | jq -r .id)

# 4. Upload a document
curl -s -X PUT "$API/v1/cases/$CASE/documents/passport" -H "$H" -F 'file=@passport.pdf'

# 5. Fill a form from CRM data, then mark it complete
curl -s -X PUT "$API/v1/cases/$CASE/forms/IMM%201294/answers" -H "$H" -H 'Content-Type: application/json' \
  -d '{"answers":{"surname":"Sample","given":"Alex","dob":"2001-04-12"}}'
curl -s -X POST "$API/v1/cases/$CASE/forms/IMM%201294/save" -H "$H"

# 6. Follow the case
curl -s "$API/v1/cases?externalRef=lead-4821" -H "$H"
curl -s "$API/v1/cases/$CASE" -H "$H" | jq '{status, ready, progress, lawyer}'
```

The consent has to be signed by the client in the web app; an integration cannot sign for a person. Service ids, document keys and field keys come from the catalogue and from `GET /cases/{id}/forms/{code}`; the ones above are examples.

There are no webhooks yet. Poll `GET /cases?status=...` or `GET /cases/{id}`.

## Fees and payments

Amounts are integers in minor units (cents): `18500` with `CAD` is CAD 185.00.

| Method | Path | Who | What |
|---|---|---|---|
| GET | `/v1/fees?countryId=CA` | any signed-in user, `catalog:read` | Fees of every service for this agency |
| GET | `/v1/fees/{serviceId}` | any signed-in user, `catalog:read` | Fees of one service |
| PUT | `/v1/fees/{serviceId}` | owner, admin | Set `currency`, `governmentAmount`, `processingAmount` (major units, up to 2 decimals) |
| DELETE | `/v1/fees/{serviceId}` | owner, admin | Remove the agency fee; the catalogue figure applies again |
| GET | `/v1/cases/{id}/payment` | anyone who can see the case, `cases:read` | Fees and payment state of the case |
| POST | `/v1/cases/{id}/payment/checkout` | client, owner, admin | Start a payment; returns `{ url }` of the provider's hosted page |
| POST | `/v1/cases/{id}/payment/confirm` | anyone who can see the case | Ask the provider whether the open payment is complete |
| POST | `/v1/cases/{id}/payment/record` | owner, admin | Record fees received by cash or bank transfer |
| POST | `/v1/payments/webhook/{stripe\|razorpay}` | the payment provider | Signed notification of a completed payment |

`source` on a fee is `agency` (set by the agency), `catalogue` (government fee from the shared catalogue) or `none`.
A service with a total of 0 needs no payment. Otherwise `POST /v1/cases/{id}/submit` answers 422 with `feesPaid: false` until the fees are paid.
`GET /v1/cases/{id}` now includes `payment`: `required`, `currency`, `government`, `processing`, `total`, `status` (`none`, `due`, `paid`), `paidAt`, `paidVia`, `canPay`, `testMode`.

### Connecting a gateway

Set `PAYMENT_PROVIDER` in `.env` to `stripe` or `razorpay` and fill in its keys (see `.env.example`). Then add a webhook in the provider's dashboard:

- Stripe: endpoint `<API_URL>/v1/payments/webhook/stripe`, event `checkout.session.completed`.
- Razorpay: endpoint `<API_URL>/v1/payments/webhook/razorpay`, event `payment_link.paid`.

`PAYMENT_PROVIDER=mock` is test mode: no money moves and the payment is marked paid at once. The API refuses to start with it in production.

## Assistant and conversations

A client talks to the portal assistant in a chat panel. The assistant answers from the catalogue, the agency's fees and the client's own applications; it is a set of rules, not a language model. The client can pass the conversation to the agency's team at any time.

| Method | Path | Who | What |
|---|---|---|---|
| GET | `/v1/chat` | client | Current conversation with its messages; marks team replies as read |
| POST | `/v1/chat/messages` | client | `text`; the assistant or, after a handover, the team answers |
| POST | `/v1/chat/handover` | client | Pass the conversation to the team |
| POST | `/v1/chat/end` | client | End the conversation |
| GET | `/v1/chat/waiting` | any signed-in user | `{ count }`: unread team replies for a client, waiting conversations for staff |
| GET | `/v1/chat/conversations?status=waiting` | owner, admin | Conversations handed to the team |
| GET | `/v1/chat/conversations/{id}` | owner, admin | One conversation with every message |
| POST | `/v1/chat/conversations/{id}/reply` | owner, admin | `text`; reply as the team |
| POST | `/v1/chat/conversations/{id}/close` | owner, admin | Close it |

Statuses: `assistant` (the assistant is answering), `waiting` (handed over, no team reply yet), `answered`, `closed`.

## Registration and nationality

- `POST /v1/auth/signup` takes `phone` and `nationality` (ISO 3166-1 alpha-2, for example `IN`). Both are required for a student.
- `tenant` is optional on `signup` and `login`: when it is left out and exactly one agency is active, that agency is used.
- A document in the catalogue can carry `nationalities`. It is then asked only from clients of those nationalities; a client with no nationality on file is asked for everything.
- `GET /v1/catalog/services/{id}?nationality=IN` returns the checklist for that nationality.

## Filling forms from uploaded documents

Set `DOCUMENT_READER` in `.env`: `off` (default), `mock` (sample values, development only) or `anthropic` (needs `ANTHROPIC_API_KEY`; model in `DOCUMENT_READER_MODEL`).

- After `PUT /v1/cases/{id}/documents/{docKey}` the file is read in the background. The case view shows the state per document in `documents[].read`: `status` (`none`, `reading`, `done`, `failed`), `fills` (form fields this kind of document can supply), `found` (values read from this file), `note`.
- `POST /v1/cases/{id}/documents/{docKey}/read` reads the file again and waits for the result. Roles: client, admin, owner. 10 calls a minute.
- A file is read once. Its values are kept on the document and applied to every later application of the same client.
- Values are stored as answers with `confirmed: false` and `source` set to the document key. `GET /v1/cases/{id}/forms/{code}` returns both, and the form counts them under `status.toCheck` until the client saves the form. A confirmed answer is never overwritten.
- A new application also starts with the email, phone and nationality of the account (`source: "account"`), unconfirmed.
- Removing or replacing a document deletes the unconfirmed values it supplied.
- 62 checklist documents map to 48 of the 102 form fields (`extract` in the catalogue). Declarations, background questions, travel plans and family details are never read from a document: the client answers them.

## Document verification

Every uploaded document is verified before the application goes to the lawyer. `DOCUMENT_VERIFICATION=required` (default) blocks `POST /v1/cases/{id}/submit` until each uploaded required document is verified; the 422 lists them in `documentsUnverified`. `optional` records verdicts without blocking.

- `GET /v1/cases/{id}` returns per document `check` (`status`: `none`, `pending`, `verified`, `rejected`; `note` when rejected; `requests`) and a `verification` summary.
- `GET /v1/cases/{id}/verification` is the report for staff and the lawyer: per file its SHA-256, the method (`how`, with the official link where one exists), the automatic checks, the verdict with its proof, and every issuer request with the answer.
- `POST /v1/cases/{id}/verification/{docKey}` records a verdict. Owner and admin only. Body: `result` (`verified` or `rejected`), `reference` (the proof), `note` (required when rejecting; the client sees it).
- A verdict is bound to the file's SHA-256. Replacing or removing the file voids the verdict and cancels its open requests.
- Automatic checks run on what the reader found: for a passport, the check digits of the machine-readable lines (ICAO 9303), whether they match the printed number and dates, and six months of validity; for permits, the expiry date. A passed check is not proof and never sets a verdict.

### Asking the issuer by email

- `POST /v1/cases/{id}/verification/{docKey}/ask` with `kind` (`bank`, `ca`, `employer`, `school`, `other`), `name`, `email`, optional `reference`, and `consent: true`. Client, owner or admin.
- If the address is in the agency's issuer directory the email is sent at once. Any other address is stored as `draft` until staff confirm it: `POST /v1/verification/requests/{id}/send` (body `remember: true` also adds it to the directory). `.../cancel` withdraws it.
- The email holds a one-time link, valid 14 days: `{WEB_URL}/verify/{token}`. Only the SHA-256 of the token is stored.
- Public, rate limited, no account: `GET /v1/verify/{token}`, `GET /v1/verify/{token}/file`, `POST /v1/verify/{token}` with `answer` (`confirm` or `deny`), `name`, `title`, optional `note`.
- A denial rejects the document. A confirmation verifies it once no other request for the same file is open or denied. Name, position, time and IP address of the answer are kept.
- Directory: `GET`, `POST /v1/verification/issuers`, `DELETE /v1/verification/issuers/{id}`. Queue: `GET /v1/verification/queue`, count: `GET /v1/verification/waiting`.
- Email: `MAIL_PROVIDER=log` prints the message and link in the API terminal; `smtp` sends through `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, from `MAIL_FROM`.

### Evidence and the QR code of the report

- `PUT /v1/cases/{id}/verification/{docKey}/evidence` (multipart `file`; PDF, JPEG, PNG or WebP) attaches the file that backs a verdict. Owner and admin. `GET` on the same path opens it, for staff and the lawyer. A new verdict starts without evidence.
- `POST /v1/cases/{id}/verification/share` with `includeFiles` (boolean), `consent: true` and optional `days` (1 to 365, default 90) creates the link behind the QR code. One link is active per application; a new one replaces the old. `DELETE` on the same path switches it off. The report returns the active link in `share` (`url`, `includeFiles`, `expiresAt`, `views`, `lastViewedAt`).
- The web app draws the QR code itself (`apps/web/src/lib/qr.ts`, no dependency). The link is `{WEB_URL}/report/{token}`: set `WEB_URL` to the portal's public address, or the code points at localhost.
- Public, rate limited, no account: `GET /v1/report/{token}` returns every uploaded document with status, method, proof, issuer answers, automatic checks and the file's SHA-256. `GET /v1/report/{token}/document/{docKey}` and `.../evidence/{docKey}` open the files, only when the link was created with `includeFiles: true`. Every opening of the report is counted.

## One company, with agents (B2B)

The portal belongs to one company. There is no public sign-up for new companies: `POST /v1/auth/register` works only on an empty installation.

- Roles: `superadmin` (the top account, formerly `owner`), `admin`, `lawyer`, `client` (a student), `agent` (a partner who brings students).
- `POST /v1/auth/signup` takes `role: "agent"` with `company` and `phone`. The account is created disabled and answers `{ "pending": true }` until the super admin or an admin enables it (`PATCH /v1/users/{id}` with `status: "active"`).
- `GET /v1/agent/students` and `POST /v1/agent/students` (`name`, `email`, `phone`, `nationality`, `password`): an agent's own students. A student added this way carries `agentId`.
- An agent sees only the cases of their own students, and works on them as the student would: start an application (`POST /v1/cases` with one of their `clientId`s), upload, fill forms, ask issuers, pay, submit. The consent is signed by the student only. The verification report and lawyer actions are not open to agents.
- Fees: `PUT /v1/fees/{serviceId}` takes an optional `agentProcessingAmount`. When set, applications of students who came through an agent are charged it in place of `processingAmount`. `null` or leaving it out charges agents the same. Only staff see both figures: an agent is quoted the agent fee, a student never sees it.
- Sign-in takes an email and a password. `tenant` is optional and only needed for single sign-on links.
- `GET /v1/agents` (super admin and admins): every agent with company, contact details, approval state, their students and counts of those students' applications.
- `GET /v1/lawyers`: staff get every lawyer with phone, account status, last sign-in and case counts. A signed-in lawyer gets their own profile only.

## Student profile

`GET /v1/profile` and `PUT /v1/profile` (student; an agent adds `?clientId=` for one of their own students).

The profile holds the general details every application asks for: personal, passport, address, family, education and occupation. It is not a separate record: each field is the same shared answer the forms read, so a detail saved in the profile is already on every form, and a detail typed on a form shows in the profile. Email, mobile and nationality come from the account and are not typed again.

`PUT` takes `{ "answers": { "passport_no": "…", "dob": "2001-04-12" } }`. An empty string clears a detail. Unknown keys and invalid values are refused with 422. The audit log records which fields changed, never their values. A form that was already saved keeps its saved state when a profile detail changes; the lawyer always sees the current value.

## Agent: choosing the student

In the web app an agent's choice of student travels as `?student=<id>` from My students to Services and to the service page, where it preselects `clientId` for `POST /v1/cases`.

## QR code of the verification report

Hidden in the web app (`SHOW_QR` in `components/verification-report.tsx`). The endpoints are unchanged.

## Emails

The 26 templates live in `packages/core/src/data/emails.json` and are rendered by `renderEmail` (`packages/core/src/emails.ts`) into a subject, a plain-text body and an HTML body. `NotifyService` (`apps/api/src/mail/notify.service.ts`) sends them. Sending never blocks or fails the action that caused it: a failure is logged.

With `MAIL_PROVIDER=log` (the default on a local computer) nothing is sent: each email is printed in the API terminal. Set `MAIL_PROVIDER=smtp` and the `SMTP_*` values to send for real. The logo in the emails is `apps/web/public/logo.png`, loaded from `WEB_URL`, so it shows only when `WEB_URL` is a public address.

| Email | Sent when |
|---|---|
| `welcome` | A student registers |
| `agent_registration_received`, `lawyer_registration_received`, `registration_to_approve` (to the team) | An agent or lawyer registers |
| `account_created_by_agent` | An agent adds a student |
| `agent_approved` | A self-registered agent is activated for the first time |
| `lawyer_approved` | The lawyer's country and licence are first saved |
| `application_started` | An application is created |
| `payment_receipt` | A payment is recorded as paid |
| `application_submitted`, `ready_for_review` (to the lawyer), `agent_update` | The application is submitted |
| `changes_requested`, `agent_update` | The reviewer requests changes |
| `application_filed`, `agent_update` | The application is filed |
| `new_message` | A question, consent request or reply is posted; goes to the other side, without the text |
| `document_rejected` | A document is rejected (student and their agent) |
| `documents_verified` | A verdict completes the required documents |
| `issuer_request` | The team sends a confirmation request to a trusted issuer |
| `issuer_answered` (to the team) | The issuer answers |
| `conversation_waiting` (to the team) | A student asks the assistant for the team |

Not connected yet, because the feature behind them does not exist: `password_reset`, `reminder_items`, `consent_needed`, `decision_received`, `issuer_reminder`, `case_assigned` (a case is assigned at the moment it is submitted, so `ready_for_review` covers it).

Emails never contain documents, passport or bank details, or the text of a message.
