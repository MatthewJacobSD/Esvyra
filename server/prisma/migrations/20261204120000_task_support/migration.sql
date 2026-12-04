-- Additive only: a task can ask Mentors and above for help.
ALTER TABLE "tasks" ADD COLUMN "supportRequestedAt" TIMESTAMP(3);
ALTER TABLE "tasks" ADD COLUMN "supportRequestedById" UUID;
