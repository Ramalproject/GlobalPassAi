# Architecture

## Layout

```
Browser ──> apps/web (Next.js)  ──>  apps/api (NestJS)  ──>  MySQL 8
            cookies, pages, BFF       auth, rules, data        one schema, tenant_id everywhere
Other CRMs ─────────────────────────> apps/api  (API key or OAuth 2.0 bearer)
```

- `packages/core` holds everything that is true regardless of framework: the catalogue, form definitions, answer validation, lawyer selection, readiness and status transitions. The API imports it. It has no dependencies, so it is cheap to test.
- `apps/api` is the only component that talks to the database and the only place where access is decided.
- `apps/web` is a backend-for-frontend. Server components call the API directly. Browser code calls `/api/proxy/*`, which adds the bearer token from an httpOnly cookie. The browser never holds a token.

## Tenancy

Shared database, shared schema, `tenant_id` on every table.

- The tenant is taken from the credential: the `tid` claim of the access token, or the row of the API key. No endpoint accepts a tenant id in its path, query or body.
- Every query in the services filters on `tenantId`. A record of another tenant is reported as 404, not 403, so ids cannot be probed.
- Uniqueness is per tenant (`users`: tenant + email; `cases`: client + service).
- Indexes start with `tenant_id`, so one tenant's load reads only that tenant's index ranges.

When one tenant outgrows the shared database, the same schema can be moved to its own database: `DatabaseModule` is the single place where the connection is chosen.

## Access model

| Layer | Rule |
|---|---|
| `AuthGuard` (global) | Deny by default. A route is public only with `@Public()`. |
| `@Allow({ roles })` | Which user roles may call the route. |
| `@Allow({ scopes })` | Which scopes an API key or OAuth client needs. A route without scopes is closed to machines. |
| `CasesService.visibility()` | Row level: client → own cases; lawyer → cases of their country; owner, admin and integrations → the tenant. |

## Case workflow

```
draft ──submit──> in_review ──file──> filed
  ^                   │
  └── changes_requested <──request-changes
```

- `submit` needs every required document, every client form saved and the consent signed. The response of a failed submit lists what is missing.
- On `submit` the case is assigned to an active lawyer of the same country whose practice areas cover the service; if none covers it, to the first active lawyer of that country; if the country has no lawyer, the case stays unassigned and says so.
- Status changes are a conditional `UPDATE ... WHERE status = <expected>`, so two simultaneous requests cannot both win.
- Documents and non-case-specific answers belong to the client, not to the case. A passport uploaded once is reused by the client's other applications.

## Scaling

The API keeps no state in memory between requests, so it scales by adding instances behind a load balancer. Before running more than one instance:

| Item | Now | For several instances |
|---|---|---|
| Rate limiting | In-memory counters per instance | Give `ThrottlerModule` a Redis storage |
| File storage | `LocalStorageService` (disk) | Implement `StorageService` for S3; the interface has three methods |
| Sessions | Stateless JWT + refresh tokens in MySQL | No change |
| Database | One MySQL | Aurora with read replicas; list endpoints are the first candidates for a replica |
| Catalogue | Loaded from JSON at start | No change; it is read-only |
| Background work | None; everything is done in the request | Email and document text extraction should go to a queue (RabbitMQ is already in the Firmli stack) |

Not built yet, by design of this first version: email notifications, document text extraction (the prototype's auto-fill), PDF export of filled forms, webhooks to other CRMs, an admin audit-log screen. The audit log table is written; nothing reads it yet.

## Decisions

- **Sequelize with SQL migration files**, not `sync()`: the schema is reviewed as SQL and matches the stack Firmli already runs.
- **`jose` for tokens and OpenID Connect** instead of Passport strategies: fewer moving parts, explicit checks (issuer, audience, nonce, PKCE).
- **URI versioning** (`/v1`): integrations can stay on a version while the next one is built.
- **Plain CSS with Firmli tokens** in the web app, no component library: small surface, nothing to keep in step with a UI kit.
