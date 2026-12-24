-- CreateEnum
CREATE TYPE "ShiftType" AS ENUM ('GENERAL', 'NIGHT', 'CUSTOM');

-- CreateEnum
CREATE TYPE "ShiftChangeWorkflowKind" AS ENUM ('SUPERVISOR_TO_PPC', 'MANAGER_TO_HR_EXEC');

-- CreateEnum
CREATE TYPE "ShiftChangeStatus" AS ENUM ('PENDING_PPC', 'PENDING_HR', 'PENDING_EXECUTIVE', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "ShiftDefinition" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shiftType" "ShiftType" NOT NULL DEFAULT 'CUSTOM',
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "isOvernight" BOOLEAN NOT NULL DEFAULT false,
    "paidBreakMinutes" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShiftDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShiftAssignmentRecord" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "assignedById" TEXT NOT NULL,
    "assignedByRole" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShiftAssignmentRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShiftChangeRequest" (
    "id" TEXT NOT NULL,
    "workflowKind" "ShiftChangeWorkflowKind" NOT NULL,
    "employeeId" TEXT NOT NULL,
    "currentAssignmentId" TEXT,
    "requestedShiftId" TEXT NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "reason" TEXT NOT NULL,
    "status" "ShiftChangeStatus" NOT NULL,
    "requestedById" TEXT NOT NULL,
    "requestedByRole" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "hrReviewedById" TEXT,
    "hrReviewedAt" TIMESTAMP(3),
    "hrRemarks" TEXT,
    "finalReviewedById" TEXT,
    "finalReviewedAt" TIMESTAMP(3),
    "finalRemarks" TEXT,
    "executedById" TEXT,
    "executedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShiftChangeRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShiftRotationPattern" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShiftRotationPattern_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShiftRotationStep" (
    "id" TEXT NOT NULL,
    "patternId" TEXT NOT NULL,
    "stepOrder" INTEGER NOT NULL,
    "shiftId" TEXT NOT NULL,
    "durationDays" INTEGER NOT NULL DEFAULT 7,

    CONSTRAINT "ShiftRotationStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeShiftRotation" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "patternId" TEXT NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "assignedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmployeeShiftRotation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeeklyScheduleConfig" (
    "id" TEXT NOT NULL,
    "monday" BOOLEAN NOT NULL DEFAULT true,
    "tuesday" BOOLEAN NOT NULL DEFAULT true,
    "wednesday" BOOLEAN NOT NULL DEFAULT true,
    "thursday" BOOLEAN NOT NULL DEFAULT true,
    "friday" BOOLEAN NOT NULL DEFAULT true,
    "saturday" BOOLEAN NOT NULL DEFAULT true,
    "sunday" BOOLEAN NOT NULL DEFAULT false,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WeeklyScheduleConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShiftSundayDeclaration" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "scope" "SundayWorkScope" NOT NULL,
    "departmentIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "reason" TEXT NOT NULL,
    "status" "SundayWorkStatus" NOT NULL DEFAULT 'PENDING',
    "declaredById" TEXT NOT NULL,
    "declaredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "decisionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShiftSundayDeclaration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShiftMissingAssignmentAlert" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "isAcknowledgedByPpc" BOOLEAN NOT NULL DEFAULT false,
    "ppcAckById" TEXT,
    "ppcAckAt" TIMESTAMP(3),
    "isAcknowledgedBySupervisor" BOOLEAN NOT NULL DEFAULT false,
    "supAckById" TEXT,
    "supAckAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShiftMissingAssignmentAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShiftAuditLog" (
    "id" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "reason" TEXT,
    "decision" TEXT,
    "approverId" TEXT,
    "effectiveDate" DATE,
    "previousValue" JSONB,
    "newValue" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShiftAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShiftDefinition_code_key" ON "ShiftDefinition"("code");
CREATE INDEX "ShiftDefinition_isActive_idx" ON "ShiftDefinition"("isActive");
CREATE INDEX "ShiftDefinition_isDefault_idx" ON "ShiftDefinition"("isDefault");

-- CreateIndex
CREATE INDEX "ShiftAssignmentRecord_employeeId_isActive_effectiveFrom_idx" ON "ShiftAssignmentRecord"("employeeId", "isActive", "effectiveFrom");
CREATE INDEX "ShiftAssignmentRecord_shiftId_idx" ON "ShiftAssignmentRecord"("shiftId");

-- CreateIndex
CREATE INDEX "ShiftChangeRequest_status_idx" ON "ShiftChangeRequest"("status");
CREATE INDEX "ShiftChangeRequest_employeeId_idx" ON "ShiftChangeRequest"("employeeId");
CREATE INDEX "ShiftChangeRequest_workflowKind_status_idx" ON "ShiftChangeRequest"("workflowKind", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ShiftRotationPattern_name_key" ON "ShiftRotationPattern"("name");
CREATE UNIQUE INDEX "ShiftRotationStep_patternId_stepOrder_key" ON "ShiftRotationStep"("patternId", "stepOrder");
CREATE INDEX "EmployeeShiftRotation_employeeId_isActive_idx" ON "EmployeeShiftRotation"("employeeId", "isActive");

-- CreateIndex
CREATE INDEX "ShiftSundayDeclaration_date_status_idx" ON "ShiftSundayDeclaration"("date", "status");
CREATE INDEX "ShiftSundayDeclaration_status_idx" ON "ShiftSundayDeclaration"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ShiftMissingAssignmentAlert_employeeId_key" ON "ShiftMissingAssignmentAlert"("employeeId");

-- CreateIndex
CREATE INDEX "ShiftAuditLog_entityType_entityId_idx" ON "ShiftAuditLog"("entityType", "entityId");
CREATE INDEX "ShiftAuditLog_createdAt_idx" ON "ShiftAuditLog"("createdAt");

-- AddForeignKey
ALTER TABLE "ShiftDefinition" ADD CONSTRAINT "ShiftDefinition_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftAssignmentRecord" ADD CONSTRAINT "ShiftAssignmentRecord_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShiftAssignmentRecord" ADD CONSTRAINT "ShiftAssignmentRecord_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "ShiftDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ShiftAssignmentRecord" ADD CONSTRAINT "ShiftAssignmentRecord_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftChangeRequest" ADD CONSTRAINT "ShiftChangeRequest_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShiftChangeRequest" ADD CONSTRAINT "ShiftChangeRequest_currentAssignmentId_fkey" FOREIGN KEY ("currentAssignmentId") REFERENCES "ShiftAssignmentRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ShiftChangeRequest" ADD CONSTRAINT "ShiftChangeRequest_requestedShiftId_fkey" FOREIGN KEY ("requestedShiftId") REFERENCES "ShiftDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ShiftChangeRequest" ADD CONSTRAINT "ShiftChangeRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ShiftChangeRequest" ADD CONSTRAINT "ShiftChangeRequest_hrReviewedById_fkey" FOREIGN KEY ("hrReviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ShiftChangeRequest" ADD CONSTRAINT "ShiftChangeRequest_finalReviewedById_fkey" FOREIGN KEY ("finalReviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftRotationPattern" ADD CONSTRAINT "ShiftRotationPattern_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ShiftRotationStep" ADD CONSTRAINT "ShiftRotationStep_patternId_fkey" FOREIGN KEY ("patternId") REFERENCES "ShiftRotationPattern"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShiftRotationStep" ADD CONSTRAINT "ShiftRotationStep_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "ShiftDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EmployeeShiftRotation" ADD CONSTRAINT "EmployeeShiftRotation_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EmployeeShiftRotation" ADD CONSTRAINT "EmployeeShiftRotation_patternId_fkey" FOREIGN KEY ("patternId") REFERENCES "ShiftRotationPattern"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EmployeeShiftRotation" ADD CONSTRAINT "EmployeeShiftRotation_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftSundayDeclaration" ADD CONSTRAINT "ShiftSundayDeclaration_declaredById_fkey" FOREIGN KEY ("declaredById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ShiftSundayDeclaration" ADD CONSTRAINT "ShiftSundayDeclaration_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftMissingAssignmentAlert" ADD CONSTRAINT "ShiftMissingAssignmentAlert_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
