-- CreateEnum
CREATE TYPE "WorkflowModuleType" AS ENUM ('LEAVE', 'ATTENDANCE_REGULARIZATION', 'ORG_CHANGE', 'OVERTIME', 'PURCHASE', 'STORE');
CREATE TYPE "WorkflowStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');
CREATE TYPE "WorkflowStepStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'SKIPPED', 'CANCELLED');
CREATE TYPE "WorkflowStageType" AS ENUM ('SUPERVISOR', 'PPC', 'DEPARTMENT_MANAGER', 'HR', 'EXECUTIVE');
CREATE TYPE "WorkflowHistoryAction" AS ENUM ('STARTED', 'APPROVED', 'REJECTED', 'SKIPPED', 'CANCELLED');

-- CreateTable
CREATE TABLE "WorkflowInstance" (
    "id" TEXT NOT NULL,
    "moduleType" "WorkflowModuleType" NOT NULL,
    "entityId" TEXT NOT NULL,
    "requesterUserId" TEXT NOT NULL,
    "requesterEmployeeId" TEXT,
    "departmentId" TEXT,
    "status" "WorkflowStatus" NOT NULL DEFAULT 'PENDING',
    "currentStepOrder" INTEGER,
    "idempotencyKey" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "WorkflowInstance_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WorkflowStep" (
    "id" TEXT NOT NULL,
    "workflowInstanceId" TEXT NOT NULL,
    "stepOrder" INTEGER NOT NULL,
    "stageType" "WorkflowStageType" NOT NULL,
    "assignedUserId" TEXT,
    "assignedRoleCategory" TEXT,
    "status" "WorkflowStepStatus" NOT NULL DEFAULT 'PENDING',
    "skipReason" TEXT,
    "actedByUserId" TEXT,
    "actedAt" TIMESTAMP(3),
    "comments" TEXT,
    "snapshot" JSONB,

    CONSTRAINT "WorkflowStep_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WorkflowHistory" (
    "id" TEXT NOT NULL,
    "workflowInstanceId" TEXT NOT NULL,
    "stepOrder" INTEGER,
    "action" "WorkflowHistoryAction" NOT NULL,
    "actorUserId" TEXT,
    "actorCategory" TEXT,
    "comments" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkflowHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowInstance_idempotencyKey_key" ON "WorkflowInstance"("idempotencyKey");
CREATE INDEX "WorkflowInstance_moduleType_entityId_status_idx" ON "WorkflowInstance"("moduleType", "entityId", "status");
CREATE INDEX "WorkflowInstance_requesterUserId_status_idx" ON "WorkflowInstance"("requesterUserId", "status");
CREATE INDEX "WorkflowInstance_departmentId_idx" ON "WorkflowInstance"("departmentId");

-- Partial unique index: at most one PENDING workflow per business entity (allows resubmission after REJECTED/CANCELLED)
CREATE UNIQUE INDEX "WorkflowInstance_one_pending_per_entity"
  ON "WorkflowInstance"("moduleType", "entityId") WHERE "status" = 'PENDING';

CREATE UNIQUE INDEX "WorkflowStep_workflowInstanceId_stepOrder_key" ON "WorkflowStep"("workflowInstanceId", "stepOrder");
CREATE INDEX "WorkflowStep_workflowInstanceId_status_idx" ON "WorkflowStep"("workflowInstanceId", "status");
CREATE INDEX "WorkflowStep_assignedUserId_status_idx" ON "WorkflowStep"("assignedUserId", "status");

CREATE INDEX "WorkflowHistory_workflowInstanceId_createdAt_idx" ON "WorkflowHistory"("workflowInstanceId", "createdAt");

-- AddForeignKey
ALTER TABLE "WorkflowStep" ADD CONSTRAINT "WorkflowStep_workflowInstanceId_fkey"
  FOREIGN KEY ("workflowInstanceId") REFERENCES "WorkflowInstance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WorkflowHistory" ADD CONSTRAINT "WorkflowHistory_workflowInstanceId_fkey"
  FOREIGN KEY ("workflowInstanceId") REFERENCES "WorkflowInstance"("id") ON DELETE CASCADE ON UPDATE CASCADE;
