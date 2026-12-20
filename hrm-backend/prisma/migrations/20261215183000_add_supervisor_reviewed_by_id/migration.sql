-- AlterTable
ALTER TABLE "LeaveRequest"
ADD COLUMN "supervisorReviewedById" TEXT;

-- Safe backfill only when authoritative AuditLog proves the assigned supervisor performed the review
UPDATE "LeaveRequest" AS lr
SET "supervisorReviewedById" = a."userId"
FROM "AuditLog" AS a
WHERE a."resource" = 'LeaveRequest'
  AND a."targetId" = lr."id"
  AND a."action" IN ('LEAVE_SUPERVISOR_APPROVED', 'LEAVE_SUPERVISOR_REJECTED')
  AND a."userId" IS NOT NULL
  AND a."userId" = lr."supervisorId"
  AND lr."supervisorReviewedById" IS NULL;
