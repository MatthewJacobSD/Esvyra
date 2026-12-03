# Esvyra

Campaign operations workspace for agencies and creative teams. React + Vite frontend, Express + Prisma backend, Supabase Postgres.

## Features

- Workspaces, roles, invites, audit log
- Billing (Stripe)
- Google Drive uploads with review workflow
- Post scheduler (Drive + Sheet, ramp cadence, Metricool/Meta)
- Campaigns, tasks, creators, payouts
- Organisations, devices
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
- `SECURITY.md` — security policy
- `COMPLIANCE.md` — compliance notes
- `design.md` — design rules

## License

MIT (see `LICENSE`).