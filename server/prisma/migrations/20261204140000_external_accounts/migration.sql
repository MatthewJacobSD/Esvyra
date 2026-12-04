-- Additive only: external accounts (many per provider per workspace), their encrypted tokens, and an optional account link on scheduler brands.

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('PENDING', 'CONNECTED', 'EXPIRED', 'REVOKED', 'ERROR', 'DISCONNECTED');

-- AlterTable
ALTER TABLE "social_brands" ADD COLUMN     "accountId" UUID;

-- CreateTable
CREATE TABLE "external_accounts" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "username" TEXT NOT NULL DEFAULT '',
    "displayName" TEXT NOT NULL DEFAULT '',
    "avatarUrl" TEXT NOT NULL DEFAULT '',
    "authType" TEXT NOT NULL DEFAULT 'oauth',
    "status" "AccountStatus" NOT NULL DEFAULT 'PENDING',
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "tokenExpiresAt" TIMESTAMP(3),
    "lastVerifiedAt" TIMESTAMP(3),
    "lastRefreshedAt" TIMESTAMP(3),
    "lastSyncedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "meta" JSONB NOT NULL DEFAULT '{}',
    "connectedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "external_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account_credentials" (
    "accountId" UUID NOT NULL,
    "accessToken" TEXT NOT NULL,
    "refreshToken" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "account_credentials_pkey" PRIMARY KEY ("accountId")
);

-- CreateIndex
CREATE INDEX "external_accounts_workspaceId_status_idx" ON "external_accounts"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "external_accounts_status_tokenExpiresAt_idx" ON "external_accounts"("status", "tokenExpiresAt");

-- CreateIndex
CREATE INDEX "external_accounts_connectedById_idx" ON "external_accounts"("connectedById");

-- CreateIndex
CREATE UNIQUE INDEX "external_accounts_workspaceId_provider_externalId_key" ON "external_accounts"("workspaceId", "provider", "externalId");

-- CreateIndex
CREATE INDEX "social_brands_accountId_idx" ON "social_brands"("accountId");

-- AddForeignKey
ALTER TABLE "social_brands" ADD CONSTRAINT "social_brands_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "external_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_accounts" ADD CONSTRAINT "external_accounts_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_accounts" ADD CONSTRAINT "external_accounts_connectedById_fkey" FOREIGN KEY ("connectedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_credentials" ADD CONSTRAINT "account_credentials_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "external_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "external_accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "account_credentials" ENABLE ROW LEVEL SECURITY;
