-- Additive only: device kind, agent-reported details, and pairing/agent token hashes so a device authenticates as itself.

-- CreateEnum
CREATE TYPE "DeviceKind" AS ENUM ('PHYSICAL', 'VIRTUAL');

-- AlterTable
ALTER TABLE "devices" ADD COLUMN     "agentTokenHash" TEXT,
ADD COLUMN     "agentVersion" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "capabilities" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "kind" "DeviceKind" NOT NULL DEFAULT 'PHYSICAL',
ADD COLUMN     "osVersion" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "pairedAt" TIMESTAMP(3),
ADD COLUMN     "pairingCodeHash" TEXT,
ADD COLUMN     "pairingExpiresAt" TIMESTAMP(3),
ADD COLUMN     "screenHeight" INTEGER,
ADD COLUMN     "screenWidth" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "devices_agentTokenHash_key" ON "devices"("agentTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "devices_pairingCodeHash_key" ON "devices"("pairingCodeHash");

-- CreateIndex
CREATE INDEX "devices_pairedAt_lastSeenAt_idx" ON "devices"("pairedAt", "lastSeenAt");

