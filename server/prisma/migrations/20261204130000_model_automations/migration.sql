-- Additive only: link AI models to phones and to a scheduler brand, with per-section automation settings.
-- CreateTable
CREATE TABLE "creator_devices" (
    "id" UUID NOT NULL,
    "creatorId" UUID NOT NULL,
    "deviceId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "creator_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "creator_automations" (
    "id" UUID NOT NULL,
    "creatorId" UUID NOT NULL,
    "brandId" UUID,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "lastRunAt" TIMESTAMP(3),
    "lastResult" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "creator_automations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "creator_devices_deviceId_idx" ON "creator_devices"("deviceId");

-- CreateIndex
CREATE UNIQUE INDEX "creator_devices_creatorId_deviceId_key" ON "creator_devices"("creatorId", "deviceId");

-- CreateIndex
CREATE UNIQUE INDEX "creator_automations_creatorId_key" ON "creator_automations"("creatorId");

-- CreateIndex
CREATE UNIQUE INDEX "creator_automations_brandId_key" ON "creator_automations"("brandId");

-- CreateIndex
CREATE INDEX "creator_automations_enabled_lastRunAt_idx" ON "creator_automations"("enabled", "lastRunAt");

-- AddForeignKey
ALTER TABLE "creator_devices" ADD CONSTRAINT "creator_devices_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "creators"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "creator_devices" ADD CONSTRAINT "creator_devices_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "creator_automations" ADD CONSTRAINT "creator_automations_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "creators"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "creator_automations" ADD CONSTRAINT "creator_automations_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "social_brands"("id") ON DELETE SET NULL ON UPDATE CASCADE;


ALTER TABLE "creator_devices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "creator_automations" ENABLE ROW LEVEL SECURITY;
