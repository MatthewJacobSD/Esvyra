# Esvyra

Monorepo with a React + Vite frontend and a Node.js (Express) backend using Prisma ORM against Supabase Postgres. Styles are plain CSS.

```
esvyra/
├── client/          React + Vite app (plain CSS)
├── shared/          Code used by both, e.g. plans.js (Free / Pro / Business)
└── server/          Express API + Prisma
    ├── prisma/      schema.prisma and migrations
    └── src/         app code (db.js holds the Prisma client)
```

## Requirements

- Node.js 22.18 or newer (Prisma 7 requirement; the server imports Prisma's generated TypeScript client directly)
- A Supabase project

## Setup

```bash
npm install                              # installs both workspaces and generates the Prisma client
cp server/.env.example server/.env       # then fill in your Supabase connection strings
npm run dev                              # API on :3001, web app on :5173
```

Open http://localhost:5173. The page shows whether the API and the database are reachable.

## Database

Connection strings live only in `server/.env` (git-ignored). Get both from Supabase under **Connect**:

| Variable       | Used by                 | Supabase connection                  |
| -------------- | ----------------------- | ------------------------------------ |
| `DATABASE_URL` | the running app         | Transaction pooler, port 6543        |
| `DIRECT_URL`   | Prisma CLI (migrations) | Session pooler or direct, port 5432  |

Common commands (from the repo root):

```bash
npm run db:migrate    # create and apply a migration after editing schema.prisma
npm run db:generate   # regenerate the client
npm run db:studio     # browse data
```

## File uploads (Supabase Storage)

Avatars, cover banners and the Media library upload straight from the browser to
Supabase Storage with the signed-in user's token. Run `supabase/storage.sql` once
in the Supabase SQL editor. It creates two buckets, each limited to the owner's
`<user id>/` folder:

- `profile-media` (public, images up to 8 MB): avatars and cover banners.
- `attachments` (private, images up to 10 MB and videos up to 50 MB): read through 1-hour signed URLs.

The chosen photo and cover are saved on the Supabase user as
`user_metadata.esvyra_avatar_url`, `esvyra_banner_url` and `esvyra_banner_preset`,
separate from Google's `avatar_url` so a Google sign-in never overwrites them.

## Accounts and billing

- **Sign-up / log-in**: Supabase Auth in the browser: Google, or email + password with confirmation, resend and password reset. The API verifies the access token on every request and creates a matching `users` row.
- **Workspaces**: each account creates a workspace on first login. Plans belong to the workspace.
- **Billing**: Stripe Checkout for Pro and Business (per-seat, monthly or yearly, 14-day trial on the first subscription). The Stripe customer portal handles plan changes, card updates and cancellation. A webhook at `/api/stripe/webhook` keeps the workspace plan in sync.

### First-time setup

1. `cp client/.env.example client/.env` and add the Supabase/Stripe values in `server/.env` (see `server/.env.example`).
2. `npm run db:deploy` to create the tables.
3. In Supabase > Authentication > URL Configuration, set Site URL to `http://localhost:5173` and add these redirect URLs: `http://localhost:5173/login` and `http://localhost:5173/reset-password`.
   For Google sign-in: Supabase > Authentication > Sign In / Providers > Google, turn it on and paste the Google Client ID and Client Secret there (they are not read from `.env`). In Google Cloud Console, the OAuth client's authorized redirect URI must be `https://yuhmgnjdcbbafvymxpnp.supabase.co/auth/v1/callback`.
4. With a Stripe **test** key in `server/.env`: `npm run stripe:setup` creates the products and prices.
5. Forward webhooks while developing (Stripe CLI):
   `stripe listen --forward-to localhost:3001/api/stripe/webhook`
   and put the `whsec_...` it prints in `STRIPE_WEBHOOK_SECRET`.
6. Turn on the customer portal once in Stripe test mode: Settings > Billing > Customer portal.

Test card: `4242 4242 4242 4242`, any future date, any CVC.
