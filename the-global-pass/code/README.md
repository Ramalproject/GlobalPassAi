# Firmli Visa

Multi-tenant visa and immigration case management: a NestJS API, a Next.js web app and a shared domain package in one Turborepo.

```
apps/api        NestJS 11 REST API, MySQL 8 through Sequelize, OpenAPI at /docs
apps/web        Next.js 16 (App Router, React 19) web app for clients, lawyers and agency staff
packages/core   Framework-free domain logic and the service catalogue (6 countries, 124 services, 88 forms)
docs/           API reference, architecture, security
```

## Status of this code

Read this before you rely on it.

- `packages/core` was type-checked and its 11 unit tests pass.
- `apps/api` and `apps/web` were written without installing their dependencies, so they have **not been compiled, started or tested**. Every file passed a TypeScript syntax check only. Expect to fix some type errors and version mismatches on the first `pnpm install && pnpm build`.
- There is no lockfile. Version ranges in the `package.json` files are a starting point, not a tested set.
- The form field lists come from the prototype and are not verified against the official government forms. Forms are labelled "Firmli entry copy" for that reason.

## Run it

Needs Node 22+, pnpm 9+, Docker (for MySQL).

```bash
pnpm install
cp .env.example .env                      # then replace the three secrets (commands are in the file)
cp apps/web/.env.example apps/web/.env.local
pnpm db:up                                # MySQL 8.4 in Docker
pnpm db:migrate                           # applies apps/api/db/migrations/*.sql
pnpm db:seed                              # optional demo agency "northway"
pnpm dev                                  # API on :4000, web on :3000
```

Open http://localhost:3000. With the seed: `superadmin@example.com`, `agent@example.com`, `client@example.com` or `priya@example.com`, password `demo-password-123`. API reference: http://localhost:4000/docs.

| Command | What it does |
|---|---|
| `pnpm build` | Builds core, then API and web (Turbo caches each) |
| `pnpm lint` | Type-checks every package |
| `pnpm test` | Runs the unit tests |
| `pnpm api:openapi` | Writes `docs/openapi.json` from the running code |

## What is in it

- **Tenancy**: one database, a `tenant_id` on every table and in every query. The tenant comes from the credential, never from the request.
- **Sign-in**: password (argon2id), OpenID Connect single sign-on per agency, rotating refresh tokens.
- **Integrations**: API keys and OAuth 2.0 client credentials, both limited by scopes, for other CRMs.
- **Roles**: owner, admin, lawyer, client. A client sees their own cases, a lawyer the cases of their own country.
- **Cases**: document checklist with uploads, entry copies of the forms, consent, messages and consent requests, timeline, automatic assignment to a lawyer of the case's country.

Details: [docs/API.md](docs/API.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/SECURITY.md](docs/SECURITY.md).
