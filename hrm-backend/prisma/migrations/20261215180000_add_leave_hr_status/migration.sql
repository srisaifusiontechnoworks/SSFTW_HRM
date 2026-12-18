-- AlterTable
ALTER TABLE "LeaveRequest"
ADD COLUMN "hrStatus" "HrExceptionStatus" NOT NULL DEFAULT 'NONE',
ADD COLUMN "hrReviewedById" TEXT,
ADD COLUMN "hrReviewedAt" TIMESTAMP(3),
ADD COLUMN "hrRemarks" TEXT;

-- Safe backfill: only PENDING requests where Supervisor already approved and finalStatus is still PENDING
UPDATE "LeaveRequest"
SET "hrStatus" = 'PENDING'
WHERE "status" = 'PENDING'
  AND "supervisorStatus" = 'APPROVED'
  AND "finalStatus" = 'PENDING'
  AND "requiresHrException" = false;
