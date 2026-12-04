-- Additive only: existing code keeps working before and after this runs.

-- Task board: who may pick a task, and whether it was self-picked.
ALTER TABLE "tasks" ADD COLUMN "minRole" "Role" NOT NULL DEFAULT 'MEMBER';
ALTER TABLE "tasks" ADD COLUMN "selfAssigned" BOOLEAN NOT NULL DEFAULT false;
-- "blocked" is now a flag (blockedReason), not a column on the board.
UPDATE "tasks" SET "status" = 'in_progress' WHERE "status" = 'blocked';

-- Creators are AI models.
ALTER TABLE "creators" ADD COLUMN "persona" TEXT NOT NULL DEFAULT '';
ALTER TABLE "creators" ADD COLUMN "niche" TEXT NOT NULL DEFAULT '';
ALTER TABLE "creators" ADD COLUMN "generator" TEXT NOT NULL DEFAULT '';
ALTER TABLE "creators" ADD COLUMN "avatarUrl" TEXT NOT NULL DEFAULT '';

-- Devices: brand and model picked from a list; serials are generated.
ALTER TABLE "devices" ADD COLUMN "brand" TEXT NOT NULL DEFAULT '';
ALTER TABLE "devices" ADD COLUMN "model" TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX "devices_workspaceId_serial_key" ON "devices"("workspaceId", "serial") WHERE "serial" <> '';

-- Integrations a workspace has turned on (OneDrive keeps its encrypted token here).
CREATE TABLE "integration_connections" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "accountLabel" TEXT NOT NULL DEFAULT '',
    "secret" TEXT,
    "meta" JSONB NOT NULL DEFAULT '{}',
    "connectedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "integration_connections_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "integration_connections_workspaceId_provider_key" ON "integration_connections"("workspaceId", "provider");
ALTER TABLE "integration_connections" ADD CONSTRAINT "integration_connections_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "integration_connections" ADD CONSTRAINT "integration_connections_connectedById_fkey" FOREIGN KEY ("connectedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- Only the API server (which bypasses RLS) reads this table.
ALTER TABLE "integration_connections" ENABLE ROW LEVEL SECURITY;
