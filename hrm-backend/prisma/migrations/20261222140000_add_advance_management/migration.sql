-- AlterEnum
ALTER TYPE "WorkflowModuleType" ADD VALUE 'ADVANCE';
ALTER TYPE "WorkflowModuleType" ADD VALUE 'ADVANCE_POLICY';

-- CreateEnum
CREATE TYPE "AdvanceCategory" AS ENUM ('SALARY_ADVANCE', 'LOAN');
CREATE TYPE "AdvancePolicyStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'RETURNED');
CREATE TYPE "AdvanceRequestStatus" AS ENUM ('PENDING_APPROVAL', 'RETURNED', 'APPROVED_AWAITING_DISBURSEMENT', 'DISBURSED', 'REPAYING', 'SETTLED', 'REJECTED', 'CANCELLED');
CREATE TYPE "AdvanceRepaymentMethod" AS ENUM ('PAYROLL_DEDUCTION', 'MANUAL_CASH', 'MANUAL_BANK', 'FINAL_SETTLEMENT');

-- CreateTable
CREATE TABLE "AdvancePolicy" (
  "id" TEXT NOT NULL,
  "category" "AdvanceCategory" NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "status" "AdvancePolicyStatus" NOT NULL DEFAULT 'DRAFT',
  "salaryComponent" TEXT NOT NULL,
  "maxConcurrentAdvances" INTEGER NOT NULL DEFAULT 1,
  "maxMonthlyDeduction" DECIMAL(12,2) NOT NULL,
  "repaymentStartMonthsAfter" INTEGER NOT NULL DEFAULT 1,
  "effectiveFrom" DATE NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT false,
  "createdById" TEXT NOT NULL,
  "reviewedById" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "reviewRemarks" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdvancePolicy_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AdvanceRequest" (
  "id" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "requesterUserId" TEXT NOT NULL,
  "policyId" TEXT,
  "category" "AdvanceCategory" NOT NULL,
  "status" "AdvanceRequestStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
  "requestedAmount" DECIMAL(12,2) NOT NULL,
  "approvedAmount" DECIMAL(12,2),
  "tenureMonths" INTEGER NOT NULL DEFAULT 1,
  "monthlyInstallment" DECIMAL(12,2),
  "reason" TEXT NOT NULL,
  "earnedSalarySnap" DECIMAL(12,2),
  "calculationSnap" JSONB,
  "isAboveCeiling" BOOLEAN NOT NULL DEFAULT false,
  "aboveCeilingReason" TEXT,
  "disbursedAmount" DECIMAL(12,2),
  "disbursedAt" TIMESTAMP(3),
  "disbursedById" TEXT,
  "disbursementRef" TEXT,
  "outstandingPrincipal" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "reviewRemarks" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdvanceRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AdvanceRepayment" (
  "id" TEXT NOT NULL,
  "advanceRequestId" TEXT NOT NULL,
  "installmentNumber" INTEGER NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "method" "AdvanceRepaymentMethod" NOT NULL,
  "reference" TEXT NOT NULL,
  "evidenceNote" TEXT,
  "payrollRunId" TEXT,
  "recordedById" TEXT NOT NULL,
  "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdvanceRepayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AdvancePolicy_category_status_effectiveFrom_idx" ON "AdvancePolicy"("category", "status", "effectiveFrom");
CREATE INDEX "AdvanceRequest_employeeId_status_idx" ON "AdvanceRequest"("employeeId", "status");
CREATE INDEX "AdvanceRequest_requesterUserId_idx" ON "AdvanceRequest"("requesterUserId");
CREATE UNIQUE INDEX "AdvanceRepayment_advanceRequestId_payrollRunId_key" ON "AdvanceRepayment"("advanceRequestId", "payrollRunId");
CREATE INDEX "AdvanceRepayment_advanceRequestId_paidAt_idx" ON "AdvanceRepayment"("advanceRequestId", "paidAt");

-- AddForeignKey
ALTER TABLE "AdvanceRequest" ADD CONSTRAINT "AdvanceRequest_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "AdvancePolicy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AdvanceRepayment" ADD CONSTRAINT "AdvanceRepayment_advanceRequestId_fkey" FOREIGN KEY ("advanceRequestId") REFERENCES "AdvanceRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "AdvanceDisbursement" (
  "id" TEXT NOT NULL,
  "advanceRequestId" TEXT NOT NULL,
  "approvedAmount" DECIMAL(12,2) NOT NULL,
  "disbursedAmount" DECIMAL(12,2) NOT NULL,
  "paymentMethod" TEXT NOT NULL DEFAULT 'BANK_TRANSFER',
  "reference" TEXT NOT NULL,
  "disbursedById" TEXT NOT NULL,
  "remarks" TEXT,
  "disbursedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdvanceDisbursement_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AdvanceDisbursement_advanceRequestId_key" ON "AdvanceDisbursement"("advanceRequestId");
ALTER TABLE "AdvanceDisbursement" ADD CONSTRAINT "AdvanceDisbursement_advanceRequestId_fkey" FOREIGN KEY ("advanceRequestId") REFERENCES "AdvanceRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "AdvanceInstallment" (
  "id" TEXT NOT NULL,
  "advanceRequestId" TEXT NOT NULL,
  "installmentNumber" INTEGER NOT NULL,
  "dueDate" DATE NOT NULL,
  "scheduledAmount" DECIMAL(12,2) NOT NULL,
  "collectedAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "remainingAmount" DECIMAL(12,2) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdvanceInstallment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AdvanceInstallment_advanceRequestId_installmentNumber_key" ON "AdvanceInstallment"("advanceRequestId", "installmentNumber");
CREATE INDEX "AdvanceInstallment_advanceRequestId_dueDate_idx" ON "AdvanceInstallment"("advanceRequestId", "dueDate");
ALTER TABLE "AdvanceInstallment" ADD CONSTRAINT "AdvanceInstallment_advanceRequestId_fkey" FOREIGN KEY ("advanceRequestId") REFERENCES "AdvanceRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "AdvanceRepaymentReversal" (
  "id" TEXT NOT NULL,
  "repaymentId" TEXT NOT NULL,
  "reversedAmount" DECIMAL(12,2) NOT NULL,
  "reason" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "reversedById" TEXT NOT NULL,
  "reversedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdvanceRepaymentReversal_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AdvanceRepaymentReversal_repaymentId_key" ON "AdvanceRepaymentReversal"("repaymentId");
ALTER TABLE "AdvanceRepaymentReversal" ADD CONSTRAINT "AdvanceRepaymentReversal_repaymentId_fkey" FOREIGN KEY ("repaymentId") REFERENCES "AdvanceRepayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "AdvanceRepaymentAllocation" (
  "id" TEXT NOT NULL,
  "repaymentId" TEXT NOT NULL,
  "installmentId" TEXT NOT NULL,
  "allocatedAmount" DECIMAL(12,2) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdvanceRepaymentAllocation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AdvanceRepaymentAllocation_repaymentId_installmentId_key" ON "AdvanceRepaymentAllocation"("repaymentId", "installmentId");
CREATE INDEX "AdvanceRepaymentAllocation_installmentId_idx" ON "AdvanceRepaymentAllocation"("installmentId");
ALTER TABLE "AdvanceRepaymentAllocation" ADD CONSTRAINT "AdvanceRepaymentAllocation_repaymentId_fkey" FOREIGN KEY ("repaymentId") REFERENCES "AdvanceRepayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AdvanceRepaymentAllocation" ADD CONSTRAINT "AdvanceRepaymentAllocation_installmentId_fkey" FOREIGN KEY ("installmentId") REFERENCES "AdvanceInstallment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
