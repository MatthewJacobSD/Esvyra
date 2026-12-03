import "dotenv/config";
import { defineConfig } from "prisma/config";

// The Prisma CLI (migrate, studio, db pull) uses DIRECT_URL, a non-transaction-pooled
// connection, because migrations need session features. The running app uses
// DATABASE_URL through the pg adapter (see src/db.js).
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
  },
});
