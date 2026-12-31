-- CreateEnum
CREATE TYPE "OvertimeType" AS ENUM ('PLANNED', 'EMERGENCY');
CREATE TYPE "OvertimeStatus" AS ENUM (
  'PENDING_APPROVAL',
  'RETURNED_TO_SUPERVISOR',
  'APPROVED_AWAITING_ATTENDANCE',
  'ATTENDANCE_VERIFIED',
  'ATTENDANCE_MISMATCH',
  'PAYROLL_READY',
  'REJECTED',
  'CANCELLED'
);
CREATE TYPE "OvertimeRateStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "OvertimeEligibilityHistory" (
  "id" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "previousEligible" BOOLEAN NOT NULL,
  "eligible" BOOLEAN NOT NULL,
  "reason" TEXT NOT NULL,
  "changedById" TEXT NOT NULL,
  "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OvertimeEligibilityHistory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OvertimeRequest" (
  "id" TEXT NOT NULL,
  "type" "OvertimeType" NOT NULL,
  "status" "OvertimeStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
  "jobName" TEXT NOT NULL,
  "workDescription" TEXT NOT NULL,
  "jobCode" TEXT,
  "departmentId" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "requiredEmployees" INTEGER NOT NULL DEFAULT 1,
  "otDate" DATE NOT NULL,
  "startTime" TEXT NOT NULL,
  "endTime" TEXT NOT NULL,
  "actualWorkStart" TIMESTAMP(3),
  "requesterUserId" TEXT NOT NULL,
  "supervisorUserId" TEXT,
  "rateMultiplierSnap" DECIMAL(5,2),
  "cancellationReason" TEXT,
  "cancelledById" TEXT,
  "cancelledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OvertimeRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OvertimeAssignment" (
  "id" TEXT NOT NULL,
  "overtimeRequestId" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "shiftCode" TEXT,
  "attendanceStatus" TEXT NOT NULL DEFAULT 'PENDING',
  "attendanceNotes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OvertimeAssignment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OvertimeAssignmentHistory" (
  "id" TEXT NOT NULL,
  "overtimeRequestId" TEXT NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "previousEmpIds" JSONB,
  "newEmpIds" JSONB,
  "reason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OvertimeAssignmentHistory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OvertimeRateConfig" (
  "id" TEXT NOT NULL,
  "rateMultiplier" DECIMAL(5,2) NOT NULL,
  "effectiveFrom" DATE NOT NULL,
  "reason" TEXT NOT NULL,
  "status" "OvertimeRateStatus" NOT NULL DEFAULT 'PENDING',
  "proposedById" TEXT NOT NULL,
  "reviewedById" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "reviewRemarks" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OvertimeRateConfig_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OvertimeEligibilityHistory_employeeId_changedAt_idx" ON "OvertimeEligibilityHistory"("employeeId", "changedAt");
CREATE INDEX "OvertimeRequest_departmentId_otDate_idx" ON "OvertimeRequest"("departmentId", "otDate");
CREATE INDEX "OvertimeRequest_status_otDate_idx" ON "OvertimeRequest"("status", "otDate");
CREATE INDEX "OvertimeRequest_requesterUserId_idx" ON "OvertimeRequest"("requesterUserId");
CREATE UNIQUE INDEX "OvertimeAssignment_overtimeRequestId_employeeId_key" ON "OvertimeAssignment"("overtimeRequestId", "employeeId");
CREATE INDEX "OvertimeAssignment_employeeId_idx" ON "OvertimeAssignment"("employeeId");
CREATE INDEX "OvertimeAssignmentHistory_overtimeRequestId_createdAt_idx" ON "OvertimeAssignmentHistory"("overtimeRequestId", "createdAt");
CREATE INDEX "OvertimeRateConfig_status_effectiveFrom_idx" ON "OvertimeRateConfig"("status", "effectiveFrom");

-- AddForeignKey
ALTER TABLE "OvertimeEligibilityHistory" ADD CONSTRAINT "OvertimeEligibilityHistory_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OvertimeRequest" ADD CONSTRAINT "OvertimeRequest_requesterUserId_fkey" FOREIGN KEY ("requesterUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OvertimeAssignment" ADD CONSTRAINT "OvertimeAssignment_overtimeRequestId_fkey" FOREIGN KEY ("overtimeRequestId") REFERENCES "OvertimeRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OvertimeAssignmentHistory" ADD CONSTRAINT "OvertimeAssignmentHistory_overtimeRequestId_fkey" FOREIGN KEY ("overtimeRequestId") REFERENCES "OvertimeRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OvertimeRateConfig" ADD CONSTRAINT "OvertimeRateConfig_proposedById_fkey" FOREIGN KEY ("proposedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OvertimeRateConfig" ADD CONSTRAINT "OvertimeRateConfig_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
