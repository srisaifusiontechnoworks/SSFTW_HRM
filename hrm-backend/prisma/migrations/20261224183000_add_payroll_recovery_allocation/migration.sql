-- CreateEnum
CREATE TYPE "PayrollRecoveryAllocationStatus" AS ENUM ('DRAFT', 'RESERVED', 'SETTLED', 'RELEASED');

-- CreateTable
CREATE TABLE "PayrollRecoveryAllocation" (
    "id" TEXT NOT NULL,
    "payrollRunId" TEXT NOT NULL,
    "payslipId" TEXT NOT NULL,
    "advanceRequestId" TEXT NOT NULL,
    "installmentId" TEXT NOT NULL,
    "recoveryType" TEXT NOT NULL,
    "allocatedAmount" DECIMAL(12,2) NOT NULL,
    "reservedAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "settledAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "status" "PayrollRecoveryAllocationStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayrollRecoveryAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PayrollRecoveryAllocation_payslipId_installmentId_key" ON "PayrollRecoveryAllocation"("payslipId", "installmentId");

-- CreateIndex
CREATE INDEX "PayrollRecoveryAllocation_payrollRunId_status_idx" ON "PayrollRecoveryAllocation"("payrollRunId", "status");

-- CreateIndex
CREATE INDEX "PayrollRecoveryAllocation_installmentId_status_idx" ON "PayrollRecoveryAllocation"("installmentId", "status");
