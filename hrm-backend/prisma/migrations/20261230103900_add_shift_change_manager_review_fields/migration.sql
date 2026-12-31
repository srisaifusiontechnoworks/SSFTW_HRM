-- AlterTable
ALTER TABLE "ShiftChangeRequest"
ADD COLUMN IF NOT EXISTS "managerReviewedAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "managerDecision" TEXT,
ADD COLUMN IF NOT EXISTS "managerRemarks" TEXT,
ADD COLUMN IF NOT EXISTS "proposalVersions" JSONB;
