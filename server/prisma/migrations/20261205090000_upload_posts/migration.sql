-- Phase 4: link scheduled posts to approved Drive uploads (additive, nullable).
-- AlterTable
ALTER TABLE "social_posts" ADD COLUMN     "submissionId" UUID;

-- CreateIndex
CREATE INDEX "social_posts_submissionId_idx" ON "social_posts"("submissionId");

-- AddForeignKey
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "submissions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

