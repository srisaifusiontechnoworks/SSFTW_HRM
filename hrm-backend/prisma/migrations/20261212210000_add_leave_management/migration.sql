-- CreateEnum
CREATE TYPE "SupervisorReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXCEPTION_REQUIRED');
CREATE TYPE "HrExceptionStatus" AS ENUM ('NONE', 'PENDING', 'APPROVED', 'REJECTED');
CREATE TYPE "FinalApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TYPE "CancellationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TYPE "HalfDaySession" AS ENUM ('FIRST_HALF', 'SECOND_HALF');
CREATE TYPE "CalendarDayType" AS ENUM ('WORKING', 'WEEKLY_OFF', 'PUBLIC_HOLIDAY', 'GOVERNMENT_HOLIDAY');
CREATE TYPE "LeaveDeductionType" AS ENUM ('NONE', 'CL', 'LOP', 'BRIDGED_LOP');
CREATE TYPE "LeaveLedgerType" AS ENUM ('MONTHLY_CREDIT', 'CL_CONSUMPTION', 'CL_RESTORATION', 'HR_ADJUSTMENT', 'MONTHLY_EXPIRY', 'REGULARIZATION', 'CANCELLATION_REVERSAL');
CREATE TYPE "CancellationRestorationDecision" AS ENUM ('RESTORE_ORIGINAL_PERIOD', 'APPROVE_WITHOUT_RESTORATION');
CREATE TYPE "AbsenceDecision" AS ENUM ('REGULARIZE_CL', 'MARK_LOP');
CREATE TYPE "CalendarScope" AS ENUM ('COMPANY', 'DEPARTMENT', 'EMPLOYEE');
CREATE TYPE "HolidayType" AS ENUM ('PUBLIC', 'GOVERNMENT');
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- AlterTable: LeaveRequest (additive + safe for legacy rows)
ALTER TABLE "LeaveRequest"
  ADD COLUMN "workflowVersion" INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN "durationDays" DECIMAL(5,2),
  ADD COLUMN "isHalfDay" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "halfDaySession" "HalfDaySession",
  ADD COLUMN "clDays" DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN "lopDays" DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN "bridgedDays" DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN "supervisorId" TEXT,
  ADD COLUMN "supervisorStatus" "SupervisorReviewStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "supervisorReviewedAt" TIMESTAMP(3),
  ADD COLUMN "supervisorRemarks" TEXT,
  ADD COLUMN "requiresHrException" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "exceptionStatus" "HrExceptionStatus" NOT NULL DEFAULT 'NONE',
  ADD COLUMN "exceptionReason" TEXT,
  ADD COLUMN "exceptionReviewedById" TEXT,
  ADD COLUMN "exceptionReviewedAt" TIMESTAMP(3),
  ADD COLUMN "exceptionRemarks" TEXT,
  ADD COLUMN "finalApproverId" TEXT,
  ADD COLUMN "finalStatus" "FinalApprovalStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "finalReviewedAt" TIMESTAMP(3),
  ADD COLUMN "finalRemarks" TEXT,
  ADD COLUMN "calculationSnapshot" JSONB;

UPDATE "LeaveRequest" SET "workflowVersion" = 1 WHERE "workflowVersion" = 2;

-- Update LeaveRequest.employeeId foreign key to ON DELETE RESTRICT
ALTER TABLE "LeaveRequest" DROP CONSTRAINT "LeaveRequest_employeeId_fkey";
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_employeeId_fkey"
  FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable: LeaveRequestAllocation
CREATE TABLE "LeaveRequestAllocation" (
  "id" TEXT NOT NULL,
  "leaveRequestId" TEXT NOT NULL,
  "year" INTEGER NOT NULL,
  "month" INTEGER NOT NULL,
  "clDays" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "lopDays" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "bridgedDays" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LeaveRequestAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable: LeaveRequestDay
CREATE TABLE "LeaveRequestDay" (
  "id" TEXT NOT NULL,
  "leaveRequestId" TEXT NOT NULL,
  "date" DATE NOT NULL,
  "year" INTEGER NOT NULL,
  "month" INTEGER NOT NULL,
  "calendarType" "CalendarDayType" NOT NULL,
  "deductionType" "LeaveDeductionType" NOT NULL,
  "quantity" DECIMAL(5,2) NOT NULL,
  "isBridged" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LeaveRequestDay_pkey" PRIMARY KEY ("id")
);

-- CreateTable: EmployeeSupervisorAssignment
CREATE TABLE "EmployeeSupervisorAssignment" (
  "id" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "supervisorUserId" TEXT NOT NULL,
  "assignedById" TEXT NOT NULL,
  "reason" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3),
  CONSTRAINT "EmployeeSupervisorAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable: EmployeeShiftAssignment
CREATE TABLE "EmployeeShiftAssignment" (
  "id" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "shiftCode" TEXT NOT NULL,
  "effectiveFrom" DATE NOT NULL,
  "effectiveTo" DATE,
  "assignedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EmployeeShiftAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable: ProbationEligibilityHistory
CREATE TABLE "ProbationEligibilityHistory" (
  "id" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "eligible" BOOLEAN NOT NULL DEFAULT true,
  "effectiveFrom" DATE NOT NULL,
  "reason" TEXT NOT NULL,
  "changedById" TEXT NOT NULL,
  "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProbationEligibilityHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable: LeavePolicy
CREATE TABLE "LeavePolicy" (
  "id" TEXT NOT NULL,
  "monthlyClEntitlement" DECIMAL(5,2) NOT NULL DEFAULT 1,
  "annualClEntitlement" DECIMAL(5,2) NOT NULL DEFAULT 12,
  "noClSalaryDays" DECIMAL(5,2) NOT NULL DEFAULT 31,
  "halfDayClSalaryDays" DECIMAL(5,2) NOT NULL DEFAULT 29.5,
  "fullDayClSalaryDays" DECIMAL(5,2) NOT NULL DEFAULT 29,
  "minAdvanceNoticeDays" INTEGER NOT NULL DEFAULT 0,
  "effectiveFrom" DATE NOT NULL,
  "effectiveTo" DATE,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LeavePolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable: LeaveBalance
CREATE TABLE "LeaveBalance" (
  "id" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "year" INTEGER NOT NULL,
  "month" INTEGER NOT NULL,
  "entitledCl" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "consumedCl" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "expiredCl" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "restoredCl" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "adjustedCl" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LeaveBalance_pkey" PRIMARY KEY ("id")
);

-- CreateTable: LeaveLedger
CREATE TABLE "LeaveLedger" (
  "id" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "year" INTEGER NOT NULL,
  "month" INTEGER NOT NULL,
  "transactionType" "LeaveLedgerType" NOT NULL,
  "quantity" DECIMAL(5,2) NOT NULL,
  "effectiveDate" DATE NOT NULL,
  "referenceType" TEXT NOT NULL,
  "referenceId" TEXT NOT NULL,
  "reversedLedgerId" TEXT,
  "idempotencyKey" TEXT NOT NULL,
  "remarks" TEXT,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LeaveLedger_pkey" PRIMARY KEY ("id")
);

-- CreateTable: LeaveCancellation
CREATE TABLE "LeaveCancellation" (
  "id" TEXT NOT NULL,
  "leaveRequestId" TEXT NOT NULL,
  "requestedByEmployeeId" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "status" "CancellationStatus" NOT NULL DEFAULT 'PENDING',
  "isPostExpiry" BOOLEAN NOT NULL DEFAULT false,
  "restorationDecision" "CancellationRestorationDecision",
  "reviewedById" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "remarks" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LeaveCancellation_pkey" PRIMARY KEY ("id")
);

-- CreateTable: UninformedAbsence
CREATE TABLE "UninformedAbsence" (
  "id" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "startDate" DATE NOT NULL,
  "endDate" DATE NOT NULL,
  "investigationReason" TEXT NOT NULL,
  "decision" "AbsenceDecision" NOT NULL,
  "clDays" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "lopDays" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "decidedById" TEXT NOT NULL,
  "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "remarks" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UninformedAbsence_pkey" PRIMARY KEY ("id")
);

-- CreateTable: WeeklyOffRule
CREATE TABLE "WeeklyOffRule" (
  "id" TEXT NOT NULL,
  "scope" "CalendarScope" NOT NULL DEFAULT 'COMPANY',
  "dayOfWeek" INTEGER NOT NULL,
  "shiftCode" TEXT,
  "departmentId" TEXT,
  "employeeId" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WeeklyOffRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable: HolidayCalendar
CREATE TABLE "HolidayCalendar" (
  "id" TEXT NOT NULL,
  "scope" "CalendarScope" NOT NULL DEFAULT 'COMPANY',
  "date" DATE NOT NULL,
  "name" TEXT NOT NULL,
  "holidayType" "HolidayType" NOT NULL,
  "departmentId" TEXT,
  "employeeId" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "HolidayCalendar_pkey" PRIMARY KEY ("id")
);

-- CreateTable: NotificationOutbox
CREATE TABLE "NotificationOutbox" (
  "id" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "recipientUserId" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "idempotencyKey" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "processedAt" TIMESTAMP(3),
  CONSTRAINT "NotificationOutbox_pkey" PRIMARY KEY ("id")
);

-- Indexes & Partial Unique Indexes
CREATE INDEX "LeaveRequest_workflowVersion_idx" ON "LeaveRequest"("workflowVersion");
CREATE INDEX "LeaveRequest_supervisorId_idx" ON "LeaveRequest"("supervisorId");
CREATE INDEX "LeaveRequest_finalApproverId_idx" ON "LeaveRequest"("finalApproverId");
CREATE INDEX "LeaveRequest_startDate_endDate_idx" ON "LeaveRequest"("startDate", "endDate");
CREATE UNIQUE INDEX "LeaveRequestAllocation_leaveRequestId_year_month_key" ON "LeaveRequestAllocation"("leaveRequestId", "year", "month");
CREATE INDEX "LeaveRequestAllocation_year_month_idx" ON "LeaveRequestAllocation"("year", "month");
CREATE UNIQUE INDEX "LeaveRequestDay_leaveRequestId_date_key" ON "LeaveRequestDay"("leaveRequestId", "date");
CREATE INDEX "LeaveRequestDay_date_idx" ON "LeaveRequestDay"("date");
CREATE INDEX "LeaveRequestDay_year_month_idx" ON "LeaveRequestDay"("year", "month");
CREATE UNIQUE INDEX "EmployeeSupervisorAssignment_one_active_per_employee" ON "EmployeeSupervisorAssignment"("employeeId") WHERE "isActive" = true;
CREATE INDEX "EmployeeSupervisorAssignment_employeeId_isActive_idx" ON "EmployeeSupervisorAssignment"("employeeId", "isActive");
CREATE INDEX "EmployeeSupervisorAssignment_supervisorUserId_idx" ON "EmployeeSupervisorAssignment"("supervisorUserId");
CREATE UNIQUE INDEX "EmployeeShiftAssignment_one_open_per_employee" ON "EmployeeShiftAssignment"("employeeId") WHERE "effectiveTo" IS NULL;
CREATE INDEX "EmployeeShiftAssignment_employeeId_effectiveFrom_idx" ON "EmployeeShiftAssignment"("employeeId", "effectiveFrom");
CREATE INDEX "ProbationEligibilityHistory_employeeId_effectiveFrom_idx" ON "ProbationEligibilityHistory"("employeeId", "effectiveFrom");
CREATE INDEX "LeavePolicy_effectiveFrom_effectiveTo_isActive_idx" ON "LeavePolicy"("effectiveFrom", "effectiveTo", "isActive");
CREATE UNIQUE INDEX "LeaveBalance_employeeId_year_month_key" ON "LeaveBalance"("employeeId", "year", "month");
CREATE INDEX "LeaveBalance_year_month_idx" ON "LeaveBalance"("year", "month");
CREATE UNIQUE INDEX "LeaveLedger_reversedLedgerId_key" ON "LeaveLedger"("reversedLedgerId");
CREATE UNIQUE INDEX "LeaveLedger_idempotencyKey_key" ON "LeaveLedger"("idempotencyKey");
CREATE INDEX "LeaveLedger_employeeId_year_month_idx" ON "LeaveLedger"("employeeId", "year", "month");
CREATE INDEX "LeaveLedger_transactionType_idx" ON "LeaveLedger"("transactionType");
CREATE INDEX "LeaveLedger_effectiveDate_idx" ON "LeaveLedger"("effectiveDate");
CREATE INDEX "LeaveCancellation_leaveRequestId_status_idx" ON "LeaveCancellation"("leaveRequestId", "status");
CREATE INDEX "LeaveCancellation_requestedByEmployeeId_idx" ON "LeaveCancellation"("requestedByEmployeeId");
CREATE INDEX "UninformedAbsence_employeeId_startDate_endDate_idx" ON "UninformedAbsence"("employeeId", "startDate", "endDate");
CREATE INDEX "WeeklyOffRule_scope_isActive_idx" ON "WeeklyOffRule"("scope", "isActive");
CREATE INDEX "WeeklyOffRule_departmentId_idx" ON "WeeklyOffRule"("departmentId");
CREATE INDEX "WeeklyOffRule_employeeId_idx" ON "WeeklyOffRule"("employeeId");
CREATE INDEX "HolidayCalendar_date_scope_isActive_idx" ON "HolidayCalendar"("date", "scope", "isActive");
CREATE INDEX "HolidayCalendar_departmentId_idx" ON "HolidayCalendar"("departmentId");
CREATE INDEX "HolidayCalendar_employeeId_idx" ON "HolidayCalendar"("employeeId");
CREATE UNIQUE INDEX "NotificationOutbox_idempotencyKey_key" ON "NotificationOutbox"("idempotencyKey");
CREATE INDEX "NotificationOutbox_status_nextAttemptAt_idx" ON "NotificationOutbox"("status", "nextAttemptAt");
CREATE INDEX "NotificationOutbox_recipientUserId_idx" ON "NotificationOutbox"("recipientUserId");

-- CHECK Constraints
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_dates_valid" CHECK ("startDate" <= "endDate");
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_non_negative" CHECK ("clDays" >= 0 AND "lopDays" >= 0 AND "bridgedDays" >= 0 AND "bridgedDays" <= "lopDays");
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_duration_pos" CHECK ("durationDays" IS NULL OR "durationDays" > 0);
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_halfday_session" CHECK (("isHalfDay" = false AND "halfDaySession" IS NULL) OR ("isHalfDay" = true AND "halfDaySession" IS NOT NULL));
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_exception_consistency" CHECK (
  ("requiresHrException" = false AND "exceptionStatus" = 'NONE') OR
  ("requiresHrException" = true AND "supervisorStatus" = 'EXCEPTION_REQUIRED' AND "exceptionStatus" IN ('PENDING', 'APPROVED', 'REJECTED'))
);
ALTER TABLE "LeaveRequestAllocation" ADD CONSTRAINT "LeaveRequestAllocation_month_valid" CHECK ("month" BETWEEN 1 AND 12);
ALTER TABLE "LeaveRequestAllocation" ADD CONSTRAINT "LeaveRequestAllocation_non_negative" CHECK ("clDays" >= 0 AND "lopDays" >= 0 AND "bridgedDays" >= 0 AND "bridgedDays" <= "lopDays");
ALTER TABLE "LeaveRequestDay" ADD CONSTRAINT "LeaveRequestDay_month_valid" CHECK ("month" BETWEEN 1 AND 12);
ALTER TABLE "LeaveRequestDay" ADD CONSTRAINT "LeaveRequestDay_year_month_match" CHECK ("year" = EXTRACT(YEAR FROM "date") AND "month" = EXTRACT(MONTH FROM "date"));
ALTER TABLE "LeaveRequestDay" ADD CONSTRAINT "LeaveRequestDay_type_qty_bridged" CHECK (
  ("deductionType" = 'BRIDGED_LOP' AND "isBridged" = true AND "quantity" IN (0.5, 1)) OR
  ("deductionType" IN ('CL', 'LOP') AND "isBridged" = false AND "quantity" IN (0.5, 1)) OR
  ("deductionType" = 'NONE' AND "isBridged" = false AND "quantity" = 0)
);
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_halfday_single_date" CHECK ("isHalfDay" = false OR ("startDate" = "endDate" AND "durationDays" = 0.5));
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_v2_cl_only" CHECK ("workflowVersion" = 1 OR "leaveType" = 'CASUAL');
ALTER TABLE "LeaveLedger" ADD CONSTRAINT "LeaveLedger_year_valid" CHECK ("year" BETWEEN 2000 AND 2100);
CREATE UNIQUE INDEX "LeaveCancellation_one_pending_per_request" ON "LeaveCancellation"("leaveRequestId") WHERE "status" = 'PENDING';
ALTER TABLE "EmployeeShiftAssignment" ADD CONSTRAINT "EmployeeShiftAssignment_shiftCode_valid" CHECK ("shiftCode" IN ('SHIFT_1', 'SHIFT_2'));
ALTER TABLE "EmployeeShiftAssignment" ADD CONSTRAINT "EmployeeShiftAssignment_effective_range" CHECK ("effectiveTo" IS NULL OR "effectiveTo" >= "effectiveFrom");
ALTER TABLE "LeaveBalance" ADD CONSTRAINT "LeaveBalance_month_valid" CHECK ("month" BETWEEN 1 AND 12);
ALTER TABLE "LeaveBalance" ADD CONSTRAINT "LeaveBalance_non_negative" CHECK ("entitledCl" >= 0 AND "consumedCl" >= 0 AND "expiredCl" >= 0 AND "restoredCl" >= 0);
ALTER TABLE "LeaveLedger" ADD CONSTRAINT "LeaveLedger_month_valid" CHECK ("month" BETWEEN 1 AND 12);
ALTER TABLE "LeaveLedger" ADD CONSTRAINT "LeaveLedger_signed_qty_valid" CHECK (
  ("transactionType" IN ('MONTHLY_CREDIT', 'CL_RESTORATION', 'CANCELLATION_REVERSAL') AND "quantity" > 0) OR
  ("transactionType" IN ('CL_CONSUMPTION', 'MONTHLY_EXPIRY', 'REGULARIZATION') AND "quantity" < 0) OR
  ("transactionType" = 'HR_ADJUSTMENT' AND "quantity" <> 0)
);
ALTER TABLE "LeavePolicy" ADD CONSTRAINT "LeavePolicy_effective_range" CHECK ("effectiveTo" IS NULL OR "effectiveTo" >= "effectiveFrom");
ALTER TABLE "UninformedAbsence" ADD CONSTRAINT "UninformedAbsence_dates_valid" CHECK ("startDate" <= "endDate");
ALTER TABLE "UninformedAbsence" ADD CONSTRAINT "UninformedAbsence_decision_qty_valid" CHECK (
  ("decision" = 'REGULARIZE_CL' AND "clDays" > 0 AND "lopDays" >= 0) OR
  ("decision" = 'MARK_LOP' AND "clDays" = 0 AND "lopDays" > 0)
);
ALTER TABLE "WeeklyOffRule" ADD CONSTRAINT "WeeklyOffRule_dayOfWeek_valid" CHECK ("dayOfWeek" BETWEEN 0 AND 6);
ALTER TABLE "WeeklyOffRule" ADD CONSTRAINT "WeeklyOffRule_shiftCode_valid" CHECK ("shiftCode" IS NULL OR "shiftCode" IN ('SHIFT_1', 'SHIFT_2'));
ALTER TABLE "WeeklyOffRule" ADD CONSTRAINT "WeeklyOffRule_scope_valid" CHECK (
  ("scope" = 'COMPANY' AND "departmentId" IS NULL AND "employeeId" IS NULL) OR
  ("scope" = 'DEPARTMENT' AND "departmentId" IS NOT NULL AND "employeeId" IS NULL) OR
  ("scope" = 'EMPLOYEE' AND "employeeId" IS NOT NULL AND "departmentId" IS NULL)
);
ALTER TABLE "HolidayCalendar" ADD CONSTRAINT "HolidayCalendar_scope_valid" CHECK (
  ("scope" = 'COMPANY' AND "departmentId" IS NULL AND "employeeId" IS NULL) OR
  ("scope" = 'DEPARTMENT' AND "departmentId" IS NOT NULL AND "employeeId" IS NULL) OR
  ("scope" = 'EMPLOYEE' AND "employeeId" IS NOT NULL AND "departmentId" IS NULL)
);

-- Foreign Keys
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_exceptionReviewedById_fkey" FOREIGN KEY ("exceptionReviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_finalApproverId_fkey" FOREIGN KEY ("finalApproverId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LeaveRequestAllocation" ADD CONSTRAINT "LeaveRequestAllocation_leaveRequestId_fkey" FOREIGN KEY ("leaveRequestId") REFERENCES "LeaveRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LeaveRequestDay" ADD CONSTRAINT "LeaveRequestDay_leaveRequestId_fkey" FOREIGN KEY ("leaveRequestId") REFERENCES "LeaveRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EmployeeSupervisorAssignment" ADD CONSTRAINT "EmployeeSupervisorAssignment_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EmployeeSupervisorAssignment" ADD CONSTRAINT "EmployeeSupervisorAssignment_supervisorUserId_fkey" FOREIGN KEY ("supervisorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EmployeeSupervisorAssignment" ADD CONSTRAINT "EmployeeSupervisorAssignment_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EmployeeShiftAssignment" ADD CONSTRAINT "EmployeeShiftAssignment_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EmployeeShiftAssignment" ADD CONSTRAINT "EmployeeShiftAssignment_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProbationEligibilityHistory" ADD CONSTRAINT "ProbationEligibilityHistory_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProbationEligibilityHistory" ADD CONSTRAINT "ProbationEligibilityHistory_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LeaveBalance" ADD CONSTRAINT "LeaveBalance_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LeaveLedger" ADD CONSTRAINT "LeaveLedger_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LeaveLedger" ADD CONSTRAINT "LeaveLedger_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LeaveLedger" ADD CONSTRAINT "LeaveLedger_reversedLedgerId_fkey" FOREIGN KEY ("reversedLedgerId") REFERENCES "LeaveLedger"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LeaveCancellation" ADD CONSTRAINT "LeaveCancellation_leaveRequestId_fkey" FOREIGN KEY ("leaveRequestId") REFERENCES "LeaveRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LeaveCancellation" ADD CONSTRAINT "LeaveCancellation_requestedByEmployeeId_fkey" FOREIGN KEY ("requestedByEmployeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LeaveCancellation" ADD CONSTRAINT "LeaveCancellation_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "UninformedAbsence" ADD CONSTRAINT "UninformedAbsence_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "UninformedAbsence" ADD CONSTRAINT "UninformedAbsence_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WeeklyOffRule" ADD CONSTRAINT "WeeklyOffRule_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WeeklyOffRule" ADD CONSTRAINT "WeeklyOffRule_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "HolidayCalendar" ADD CONSTRAINT "HolidayCalendar_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "HolidayCalendar" ADD CONSTRAINT "HolidayCalendar_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Add active/endedAt consistency check on EmployeeSupervisorAssignment
ALTER TABLE "EmployeeSupervisorAssignment" ADD CONSTRAINT "EmployeeSupervisorAssignment_active_ended_valid"
  CHECK (("isActive" = true AND "endedAt" IS NULL) OR ("isActive" = false AND "endedAt" IS NOT NULL));

-- Add year range checks
ALTER TABLE "LeaveRequestAllocation" ADD CONSTRAINT "LeaveRequestAllocation_year_valid" CHECK ("year" BETWEEN 2000 AND 2100);
ALTER TABLE "LeaveBalance" ADD CONSTRAINT "LeaveBalance_year_valid" CHECK ("year" BETWEEN 2000 AND 2100);

-- Add partial unique indexes for active WeeklyOffRule & HolidayCalendar (handles nullable scope IDs safely)
CREATE UNIQUE INDEX "WeeklyOffRule_unique_active"
  ON "WeeklyOffRule"("scope", COALESCE("departmentId", ''), COALESCE("employeeId", ''), COALESCE("shiftCode", ''), "dayOfWeek")
  WHERE "isActive" = true;
CREATE UNIQUE INDEX "HolidayCalendar_unique_active"
  ON "HolidayCalendar"("scope", COALESCE("departmentId", ''), COALESCE("employeeId", ''), "date")
  WHERE "isActive" = true;

-- Update LeaveRequestAllocation & LeaveRequestDay FKs to ON DELETE RESTRICT
ALTER TABLE "LeaveRequestAllocation" DROP CONSTRAINT "LeaveRequestAllocation_leaveRequestId_fkey";
ALTER TABLE "LeaveRequestAllocation" ADD CONSTRAINT "LeaveRequestAllocation_leaveRequestId_fkey"
  FOREIGN KEY ("leaveRequestId") REFERENCES "LeaveRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LeaveRequestDay" DROP CONSTRAINT "LeaveRequestDay_leaveRequestId_fkey";
ALTER TABLE "LeaveRequestDay" ADD CONSTRAINT "LeaveRequestDay_leaveRequestId_fkey"
  FOREIGN KEY ("leaveRequestId") REFERENCES "LeaveRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
