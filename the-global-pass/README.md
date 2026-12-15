# The Global Pass

Everything for the visa and immigration portal, as of 15 December 2026 (version 37).

| Folder | What it holds |
|---|---|
| `code/` | The web app: Next.js website, NestJS API, shared core package, database migrations and seed. Its own `README.md` and `docs/` (API, Architecture, Security) explain it. |
| `design/the-global-pass-prototype.html` | The clickable prototype. Open it in a browser and click **Load demo data**. |
| `design/mobile-app/screens/` | The 22 mobile app screens as pictures: student, agent, lawyer and super admin. |
| `design/mobile-app/source/` | The mobile design files. The live, editable design is the Claude design canvas "The Global Pass mobile app". |
| `documents/` | Product overview (v37), the 26 email templates, and the portal's form and consent templates. |

## Run the web app on a Mac

```bash
cd the-global-pass/code
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Then open http://localhost:3000. Create `.env` from `.env.example` first; it is not included. Demo sign-ins, for a local computer only, use the password `demo-password-123`: `superadmin@example.com`, `client@example.com`, `agent@example.com`, `priya@example.com`.

## Not confirmed

The web app passes its tests and type checks but has not been seen running since an early version. Six emails are designed but not connected. See the open points at the end of the product overview.
