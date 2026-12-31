-- AlterEnum
ALTER TYPE "OtFinalApprovalStatus" ADD VALUE IF NOT EXISTS 'PENDING_SUPERVISOR';
ALTER TYPE "OtFinalApprovalStatus" ADD VALUE IF NOT EXISTS 'PENDING_HR';

-- AlterTable
ALTER TABLE "OvertimeInvestigationHistory"
  ADD COLUMN IF NOT EXISTS "eventType" TEXT NOT NULL DEFAULT 'APPROVAL',
  ADD COLUMN IF NOT EXISTS "previousDecision" TEXT,
  ADD COLUMN IF NOT EXISTS "previousPayableMinutes" INTEGER,
  ADD COLUMN IF NOT EXISTS "newPayableMinutes" INTEGER,
  ADD COLUMN IF NOT EXISTS "originalRejectionStage" TEXT,
  ADD COLUMN IF NOT EXISTS "resumedStage" TEXT;

-- CreateTable
CREATE TABLE IF NOT EXISTS "OvertimeVerificationHistory" (
  "id" TEXT NOT NULL,
  "overtimeAssignmentId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL DEFAULT 'ATTENDANCE_VERIFICATION',
  "outcome" "OtVerificationOutcome" NOT NULL,
  "scheduledMinutes" INTEGER NOT NULL,
  "netEligibleMinutes" INTEGER NOT NULL,
  "payableMinutes" INTEGER NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "reason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "OvertimeVerificationHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "OvertimeVerificationHistory_overtimeAssignmentId_createdAt_idx"
  ON "OvertimeVerificationHistory"("overtimeAssignmentId", "createdAt");

-- AddForeignKey
ALTER TABLE "OvertimeVerificationHistory"
  ADD CONSTRAINT "OvertimeVerificationHistory_overtimeAssignmentId_fkey"
  FOREIGN KEY ("overtimeAssignmentId") REFERENCES "OvertimeAssignment"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
