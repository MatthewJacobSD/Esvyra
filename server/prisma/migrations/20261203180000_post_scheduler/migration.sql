-- CreateEnum
CREATE TYPE "SocialPublisher" AS ENUM ('DRY_RUN', 'METRICOOL', 'META');

-- CreateEnum
CREATE TYPE "SocialPostStatus" AS ENUM ('QUEUED', 'SCHEDULED', 'PUBLISHED', 'FAILED', 'SKIPPED');

-- CreateTable
CREATE TABLE "social_brands" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "publisher" "SocialPublisher" NOT NULL DEFAULT 'DRY_RUN',
    "networks" TEXT[] DEFAULT ARRAY['facebook']::TEXT[],
    "driveFolderId" TEXT,
    "postedFolderId" TEXT,
    "sheetId" TEXT,
    "sheetRange" TEXT NOT NULL DEFAULT 'A2:B',
    "metricoolBlogId" TEXT,
    "metaPageId" TEXT,
    "cadence" JSONB NOT NULL,
    "aiGenerated" BOOLEAN NOT NULL DEFAULT false,
    "aiLabel" TEXT NOT NULL DEFAULT 'Made with AI',
    "rampStartedOn" TEXT,
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "social_brands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "social_posts" (
    "id" UUID NOT NULL,
    "brandId" UUID NOT NULL,
    "driveFileId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "caption" TEXT NOT NULL,
    "status" "SocialPostStatus" NOT NULL DEFAULT 'QUEUED',
    "scheduledFor" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "externalId" TEXT,
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "movedToPosted" BOOLEAN NOT NULL DEFAULT false,
    "views" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "social_posts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "social_brands_workspaceId_idx" ON "social_brands"("workspaceId");

-- CreateIndex
CREATE INDEX "social_posts_status_scheduledFor_idx" ON "social_posts"("status", "scheduledFor");

-- CreateIndex
CREATE UNIQUE INDEX "social_posts_brandId_driveFileId_key" ON "social_posts"("brandId", "driveFileId");

-- AddForeignKey
ALTER TABLE "social_brands" ADD CONSTRAINT "social_brands_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "social_brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Only the API (through Prisma) reads these tables. With RLS on and no policies,
-- Supabase's public Data API can't reach them.
ALTER TABLE "social_brands" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "social_posts" ENABLE ROW LEVEL SECURITY;
