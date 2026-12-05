# Esvyra Project Audit

Date: 2026-12-03  
Branch: main  
Latest commit: 4b356ec (Add Vite config to suppress chunk size warning)

## 1. Build and tests

- Client build (`npm run build --workspace=client`): ✅ passes
- Shared tests (`node --test`): ✅ 8 passed
- Server tests (`node --test`): ✅ 1 passed
- Root `npm test`: ✅ 8 shared + 1 server passed
- `npm audit`: ✅ 0 vulnerabilities

## 2. Architecture

- Monorepo workspaces: `client`, `server`, `shared`
- Frontend: React + Vite (plain CSS)
- Backend: Express + Prisma (PostgreSQL/Supabase)
- Shared package exports: `plans`, `roles`, `scheduler`
- Vercel builds client only; API proxied to Render backend

## 3. Feature inventory

Core:
- Authentication (Supabase Auth: email/password + Google)
- Workspaces, memberships, invites, roles (CEO, Co-CEO, Manager, Mentor, Member)
- Billing (Stripe Checkout + portal + webhook)
- Google Drive uploads with review workflow
- Audit log
- Profile photos/covers (Supabase Storage)

Added from Aries parity work:
- Post scheduler (Drive + Sheet queue, ramp cadence, Metricool/Meta publishers, worker)
- Approved uploads can be queued into any brand, by hand or by the `media.queue` workflow (`docs/media.md`)
- Campaigns
- Tasks
- Creators
- Payouts
- Organisations (hierarchy + members)
- Devices (registration, physical/virtual, agent pairing, token-authenticated heartbeat, stale-device check)
- Workflows (Automations page): sync, schedule, account checks and chat reports with preflight, retries, time limits, cancel and run logs
- External accounts (Instagram via Business Login for Instagram; per-account tokens, refresh, brand linking)
- Realtime chat (rooms, messages, WebSocket broadcast)
- Legal pages (privacy, terms, cookies, data deletion)
- Security headers + CSRF origin checks
- Onboarding flow
- Playwright smoke testing infrastructure

## 4. Data model

Prisma models:
Workspace, User, Membership, Invite, Submission, DriveConnection, AuditEvent, SocialBrand, SocialPost, Campaign, Task, Creator, Payout, Organisation, OrganisationMember, Device, CreatorDevice, CreatorAutomation, ChatRoom, ChatRoomMember, ChatMessage, IntegrationConnection, ExternalAccount, AccountCredential, Workflow, WorkflowRun, WorkflowRunLog

Migrations through `20261204160000_workflows`.

## 5. Security review

- Supabase JWT verified on every API request
- Role-based permissions via `can()` and `requireMember()`
- Security headers: X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, CSP (Vercel)
- CSRF origin checks on POST/PUT/PATCH/DELETE under `/api`
- Signed, expiring media links for scheduler posts
- Device agent tokens and pairing codes stored only as SHA-256 hashes; pairing rate-limited
- External account tokens encrypted (AES-256-GCM) in `account_credentials`, never returned by the API
- RLS enabled on all custom tables
- No secrets in client bundle (only public Supabase keys)

## 6. Realtime

- WebSocket server on `/ws` with Supabase token authentication
- Room join/leave support
- Chat messages persisted and broadcast to room members
- Client `connectRealtime` hook used by Submissions and Chat

## 6.5. UI tag colour guide

Consistent 5-colour tag system across the app:
- Green (live/active): `.tone--live` with pulsing dot
- Gray (inactive): `.tone--inactive`
- Red (dangerous): `.tone--danger`
- Yellow (warning): `.tone--warning`
- Blue (info): `.tone--info`

## 7. Known limitations and follow-ups

- Chat UI is functional but minimal (no typing indicators, read receipts, or file attachments)
- Realtime presence/typing not implemented
- No Esvyra agent app ships yet; any agent can pair using the protocol in `docs/devices.md`. Devices don't run work yet (Phase 3)
- External accounts cover Instagram only; Facebook Pages still use the server token. TikTok and YouTube publishing need their own provider apps and review first
- Organisations are standalone (not yet wired into workspace tenancy)
- No comprehensive E2E/a11y suite beyond smoke test
- Some pages use demo/sample data (Dashboard, Clients, Revenue)
- Workflow steps run inside the web process's worker; one process handles all runs
- Onboarding progress stored in localStorage only
- Vercel deploy must be triggered for latest commits
- Render requires manual deploy for backend changes

## 8. Route inventory

Client routes:
/, /about, /login, /signup, /forgot-password, /reset-password, /privacy, /terms, /cookies, /data-deletion,
/app, /app/clients, /app/campaigns, /app/tasks, /app/creators, /app/payouts, /app/organisations, /app/devices,
/app/chat, /app/accounts, /app/onboarding, /app/automations, /app/scheduler, /app/revenue, /app/integrations, /app/submissions,
/app/team, /app/workspace, /app/profile

Server API routes:
/api/health, /api/health/db, /api/plans, /api/me,
/api/workspaces/:id/billing, /api/workspaces/:id/drive, /api/workspaces/:id/submissions,
/api/workspaces/:id/campaigns, /api/workspaces/:id/tasks, /api/workspaces/:id/creators,
/api/workspaces/:id/payouts, /api/workspaces/:id/organisations, /api/workspaces/:id/devices,
/api/workspaces/:id/accounts, /api/accounts/callback/:provider, /api/agent/pair, /api/agent/heartbeat, /api/workspaces/:id/workflows, /api/workspaces/:id/integrations,
/api/workspaces/:id/chat, /api/workspaces/:id/scheduler, /api/scheduler/media,
/api/workspaces/:id, /api/drive, /api/files, /api/organisations, /ws

## 9. Conclusion

The project builds and tests pass. Core SaaS functionality is intact, and the Aries-derived feature set has been ported into Esvyra with schema, API, and UI. Remaining work is polish, deeper test coverage, and production deployment.