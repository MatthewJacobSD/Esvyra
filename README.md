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
