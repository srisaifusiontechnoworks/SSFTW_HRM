-- CreateEnum
CREATE TYPE "OtVerificationOutcome" AS ENUM ('PENDING', 'VERIFIED', 'MISSING_IN', 'MISSING_OUT', 'LATE_IN', 'EARLY_CHECKOUT', 'LATE_OUT_BEYOND_GRACE');

-- CreateEnum
CREATE TYPE "OtInvestigationDecision" AS ENUM ('NET_HOURS', 'FULL_SCHEDULED');

-- CreateEnum
CREATE TYPE "OtFinalApprovalStatus" AS ENUM ('NOT_REQUIRED', 'PENDING_PPC', 'PENDING_MANAGER', 'PENDING_CEO', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "OtAmendmentType" AS ENUM ('SCHEDULE_AMENDMENT', 'CANCELLATION');

-- CreateEnum
CREATE TYPE "OtAmendmentStatus" AS ENUM ('PENDING_MANAGER', 'PENDING_CEO', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "OvertimeAssignment" ADD COLUMN     "finalApprovalStatus" "OtFinalApprovalStatus" NOT NULL DEFAULT 'NOT_REQUIRED',
ADD COLUMN     "graceMinutesSnap" INTEGER,
ADD COLUMN     "netEligibleMinutes" INTEGER,
ADD COLUMN     "outcome" "OtVerificationOutcome" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "payableMinutes" INTEGER,
ADD COLUMN     "payrollConsumedAt" TIMESTAMP(3),
ADD COLUMN     "payrollRunId" TEXT,
ADD COLUMN     "scheduledMinutes" INTEGER,
ADD COLUMN     "verifiedAt" TIMESTAMP(3),
ADD COLUMN     "verifiedById" TEXT;

-- CreateTable
CREATE TABLE "OvertimeConfig" (
    "id" TEXT NOT NULL,
    "graceMinutes" INTEGER NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OvertimeConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OvertimeInvestigationHistory" (
    "id" TEXT NOT NULL,
    "overtimeAssignmentId" TEXT NOT NULL,
    "decision" "OtInvestigationDecision" NOT NULL,
    "selectedPayableMinutes" INTEGER NOT NULL,
    "netEligibleMinutesSnap" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "approvalStatus" TEXT NOT NULL,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OvertimeInvestigationHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OvertimeAmendmentRequest" (
    "id" TEXT NOT NULL,
    "overtimeRequestId" TEXT NOT NULL,
    "type" "OtAmendmentType" NOT NULL,
    "status" "OtAmendmentStatus" NOT NULL DEFAULT 'PENDING_MANAGER',
    "originalSnapshot" JSONB NOT NULL,
    "proposedOtDate" DATE,
    "proposedStartTime" TEXT,
    "proposedEndTime" TEXT,
    "reason" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "managerReviewedById" TEXT,
    "managerReviewedAt" TIMESTAMP(3),
    "managerRemarks" TEXT,
    "ceoReviewedById" TEXT,
    "ceoReviewedAt" TIMESTAMP(3),
    "ceoRemarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OvertimeAmendmentRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OvertimeAssignment_outcome_finalApprovalStatus_idx" ON "OvertimeAssignment"("outcome", "finalApprovalStatus");

-- CreateIndex
CREATE INDEX "OvertimeConfig_effectiveFrom_createdAt_idx" ON "OvertimeConfig"("effectiveFrom", "createdAt");

-- CreateIndex
CREATE INDEX "OvertimeInvestigationHistory_overtimeAssignmentId_createdAt_idx" ON "OvertimeInvestigationHistory"("overtimeAssignmentId", "createdAt");

-- CreateIndex
CREATE INDEX "OvertimeAmendmentRequest_overtimeRequestId_status_idx" ON "OvertimeAmendmentRequest"("overtimeRequestId", "status");

-- AddForeignKey
ALTER TABLE "OvertimeInvestigationHistory" ADD CONSTRAINT "OvertimeInvestigationHistory_overtimeAssignmentId_fkey" FOREIGN KEY ("overtimeAssignmentId") REFERENCES "OvertimeAssignment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OvertimeAmendmentRequest" ADD CONSTRAINT "OvertimeAmendmentRequest_overtimeRequestId_fkey" FOREIGN KEY ("overtimeRequestId") REFERENCES "OvertimeRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
