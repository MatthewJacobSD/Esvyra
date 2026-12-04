-- Additive only: workflow definitions, their runs and run logs.

-- CreateEnum
CREATE TYPE "WorkflowRunStatus" AS ENUM ('QUEUED', 'VALIDATING', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED');

-- CreateTable
CREATE TABLE "workflows" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "trigger" JSONB NOT NULL DEFAULT '{"kind":"manual"}',
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "brandId" UUID,
    "accountId" UUID,
    "deviceId" UUID,
    "roomId" UUID,
    "maxAttempts" INTEGER NOT NULL DEFAULT 1,
    "timeoutSeconds" INTEGER NOT NULL DEFAULT 300,
    "nextRunAt" TIMESTAMP(3),
    "lastRunAt" TIMESTAMP(3),
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workflows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflow_runs" (
    "id" UUID NOT NULL,
    "workflowId" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "status" "WorkflowRunStatus" NOT NULL DEFAULT 'QUEUED',
    "trigger" TEXT NOT NULL DEFAULT 'manual',
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "deviceId" UUID,
    "checks" JSONB,
    "result" JSONB,
    "error" TEXT,
    "startedById" UUID,
    "startedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workflow_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflow_run_logs" (
    "id" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "level" TEXT NOT NULL DEFAULT 'info',
    "message" TEXT NOT NULL,

    CONSTRAINT "workflow_run_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "workflows_workspaceId_idx" ON "workflows"("workspaceId");

-- CreateIndex
CREATE INDEX "workflows_paused_nextRunAt_idx" ON "workflows"("paused", "nextRunAt");

-- CreateIndex
CREATE INDEX "workflows_brandId_idx" ON "workflows"("brandId");

-- CreateIndex
CREATE INDEX "workflows_accountId_idx" ON "workflows"("accountId");

-- CreateIndex
CREATE INDEX "workflows_deviceId_idx" ON "workflows"("deviceId");

-- CreateIndex
CREATE INDEX "workflows_roomId_idx" ON "workflows"("roomId");

-- CreateIndex
CREATE INDEX "workflows_createdById_idx" ON "workflows"("createdById");

-- CreateIndex
CREATE INDEX "workflow_runs_workflowId_createdAt_idx" ON "workflow_runs"("workflowId", "createdAt");

-- CreateIndex
CREATE INDEX "workflow_runs_workspaceId_status_idx" ON "workflow_runs"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "workflow_runs_status_createdAt_idx" ON "workflow_runs"("status", "createdAt");

-- CreateIndex
CREATE INDEX "workflow_runs_deviceId_idx" ON "workflow_runs"("deviceId");

-- CreateIndex
CREATE INDEX "workflow_runs_startedById_idx" ON "workflow_runs"("startedById");

-- CreateIndex
CREATE INDEX "workflow_run_logs_runId_at_idx" ON "workflow_run_logs"("runId", "at");

-- AddForeignKey
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "social_brands"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "external_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "chat_rooms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_runs" ADD CONSTRAINT "workflow_runs_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "workflows"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_runs" ADD CONSTRAINT "workflow_runs_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_runs" ADD CONSTRAINT "workflow_runs_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_runs" ADD CONSTRAINT "workflow_runs_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_run_logs" ADD CONSTRAINT "workflow_run_logs_runId_fkey" FOREIGN KEY ("runId") REFERENCES "workflow_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- At most one active run per workflow, and per device (duplicate and conflict prevention).
CREATE UNIQUE INDEX "workflow_runs_one_active_per_workflow" ON "workflow_runs"("workflowId") WHERE "status" IN ('QUEUED', 'VALIDATING', 'RUNNING');
CREATE UNIQUE INDEX "workflow_runs_one_active_per_device" ON "workflow_runs"("deviceId") WHERE "deviceId" IS NOT NULL AND "status" IN ('QUEUED', 'VALIDATING', 'RUNNING');

ALTER TABLE "workflows" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workflow_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workflow_run_logs" ENABLE ROW LEVEL SECURITY;
