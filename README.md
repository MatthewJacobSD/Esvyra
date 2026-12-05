# Esvyra

Campaign operations workspace for agencies and creative teams. React + Vite frontend, Express + Prisma backend, Supabase Postgres.

## Features

- Workspaces, roles, invites, audit log
- Billing (Stripe)
- Google Drive uploads with review workflow
- Post scheduler (Drive + Sheet, ramp cadence, Metricool/Meta)
- Campaigns, tasks, creators, payouts
- Organisations
- Devices: physical and virtual, agent pairing with per-device tokens and heartbeats
- External accounts: many Instagram professional accounts per workspace, each with its own official sign-in (see `docs/accounts.md`)
- Workflows: scheduled or manual jobs with preflight checks, retries, time limits and run logs
- Approved uploads go straight into any brand's post queue, posting as its linked account
- Realtime chat
- Legal pages, security headers, CSRF protection

## Requirements

- Node.js 22.18+
- Supabase project

## Setup

```bash
npm install
cp server/.env.example server/.env
cp client/.env.example client/.env
npm run dev
```

## Commands

```bash
npm run dev
npm run build
npm test
npm run db:deploy
npm run db:generate
npm run db:studio
```

## Documentation

- `AUDIT.md` — project audit
- `docs/accounts.md` — external accounts, and what Esvyra does and doesn't automate
- `docs/devices.md` — device pairing and the agent heartbeat protocol
- `docs/workflows.md` — workflows, runs, retries and the API
- `docs/media.md` — how brand-folder files and approved uploads become posts
- `SECURITY.md` — security policy
- `COMPLIANCE.md` — compliance notes
- `design.md` — design rules

## License

MIT (see `LICENSE`).