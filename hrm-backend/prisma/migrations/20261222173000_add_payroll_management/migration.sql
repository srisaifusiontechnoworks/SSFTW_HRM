-- AlterEnum
ALTER TYPE "WorkflowModuleType" ADD VALUE 'PAYROLL';

-- CreateEnum
CREATE TYPE "PayrollRunStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'FINALIZED', 'REJECTED', 'CANCELLED');
CREATE TYPE "PayrollPaymentStatus" AS ENUM ('UNPAID', 'PARTIALLY_PAID', 'PAID');

-- CreateTable
CREATE TABLE "SalaryStructure" (
  "id" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "grossSalary" DECIMAL(12,2) NOT NULL,
  "pfApplicable" BOOLEAN NOT NULL DEFAULT true,
  "esiApplicable" BOOLEAN NOT NULL DEFAULT true,
  "effectiveFrom" DATE NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SalaryStructure_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SalaryStructure_employeeId_version_key" ON "SalaryStructure"("employeeId", "version");
CREATE INDEX "SalaryStructure_employeeId_isActive_effectiveFrom_idx" ON "SalaryStructure"("employeeId", "isActive", "effectiveFrom");

CREATE TABLE "PayrollConfig" (
  "id" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "basicPct" DECIMAL(5,2) NOT NULL DEFAULT 30,
  "hraPct" DECIMAL(5,2) NOT NULL DEFAULT 30,
  "daPct" DECIMAL(5,2) NOT NULL DEFAULT 30,
  "conveyancePct" DECIMAL(5,2) NOT NULL DEFAULT 10,
  "pfBasisPct" DECIMAL(5,2) NOT NULL DEFAULT 70,
  "empPfPct" DECIMAL(5,2) NOT NULL DEFAULT 12,
  "emprEpsPct" DECIMAL(5,2) NOT NULL DEFAULT 8.33,
  "emprEpfPct" DECIMAL(5,2) NOT NULL DEFAULT 3.67,
  "empEsiPct" DECIMAL(5,2) NOT NULL DEFAULT 0.75,
  "emprEsiPct" DECIMAL(5,2) NOT NULL DEFAULT 3.25,
  "esiThreshold" DECIMAL(12,2) NOT NULL DEFAULT 21000,
  "effectiveFrom" DATE NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PayrollConfig_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PayrollConfig_isActive_effectiveFrom_idx" ON "PayrollConfig"("isActive", "effectiveFrom");

CREATE TABLE "PayrollRun" (
  "id" TEXT NOT NULL,
  "month" INTEGER NOT NULL,
  "year" INTEGER NOT NULL,
  "status" "PayrollRunStatus" NOT NULL DEFAULT 'DRAFT',
  "paymentStatus" "PayrollPaymentStatus" NOT NULL DEFAULT 'UNPAID',
  "createdById" TEXT NOT NULL,
  "reviewedById" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "reviewRemarks" TEXT,
  "finalizedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PayrollRun_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PayrollRun_month_year_key" ON "PayrollRun"("month", "year");

CREATE TABLE "PayrollEmployeeSnapshot" (
  "id" TEXT NOT NULL,
  "payrollRunId" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "calendarDays" INTEGER NOT NULL,
  "scheduledWorkingDays" INTEGER NOT NULL,
  "presentDays" DECIMAL(5,2) NOT NULL,
  "halfDays" INTEGER NOT NULL DEFAULT 0,
  "absences" DECIMAL(5,2) NOT NULL,
  "paidLeaveDays" DECIMAL(5,2) NOT NULL,
  "unpaidLeaveDays" DECIMAL(5,2) NOT NULL,
  "holidays" INTEGER NOT NULL DEFAULT 0,
  "weeklyOffs" INTEGER NOT NULL DEFAULT 0,
  "attendanceVersionRef" TEXT,
  "verified" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PayrollEmployeeSnapshot_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PayrollEmployeeSnapshot_payrollRunId_employeeId_key" ON "PayrollEmployeeSnapshot"("payrollRunId", "employeeId");
ALTER TABLE "PayrollEmployeeSnapshot" ADD CONSTRAINT "PayrollEmployeeSnapshot_payrollRunId_fkey" FOREIGN KEY ("payrollRunId") REFERENCES "PayrollRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "Payslip" (
  "id" TEXT NOT NULL,
  "payrollRunId" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "basicEarned" DECIMAL(12,2) NOT NULL,
  "hraEarned" DECIMAL(12,2) NOT NULL,
  "daEarned" DECIMAL(12,2) NOT NULL,
  "conveyanceEarned" DECIMAL(12,2) NOT NULL,
  "otPay" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "grossEarned" DECIMAL(12,2) NOT NULL,
  "empPf" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "empEsi" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "loanRecovery" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "salaryAdvanceRecovery" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "netSalary" DECIMAL(12,2) NOT NULL,
  "emprEps" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "emprEpf" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "emprEsi" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "paidAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "paymentStatus" "PayrollPaymentStatus" NOT NULL DEFAULT 'UNPAID',
  "calculationSnap" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Payslip_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Payslip_payrollRunId_employeeId_key" ON "Payslip"("payrollRunId", "employeeId");
ALTER TABLE "Payslip" ADD CONSTRAINT "Payslip_payrollRunId_fkey" FOREIGN KEY ("payrollRunId") REFERENCES "PayrollRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "PayrollOvertimeConsumption" (
  "id" TEXT NOT NULL,
  "payrollRunId" TEXT NOT NULL,
  "overtimeRequestId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PayrollOvertimeConsumption_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PayrollOvertimeConsumption_overtimeRequestId_key" ON "PayrollOvertimeConsumption"("overtimeRequestId");
ALTER TABLE "PayrollOvertimeConsumption" ADD CONSTRAINT "PayrollOvertimeConsumption_payrollRunId_fkey" FOREIGN KEY ("payrollRunId") REFERENCES "PayrollRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "PayrollPayment" (
  "id" TEXT NOT NULL,
  "payslipId" TEXT NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "method" TEXT NOT NULL DEFAULT 'BANK_TRANSFER',
  "reference" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "paidById" TEXT NOT NULL,
  "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PayrollPayment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PayrollPayment_idempotencyKey_key" ON "PayrollPayment"("idempotencyKey");
ALTER TABLE "PayrollPayment" ADD CONSTRAINT "PayrollPayment_payslipId_fkey" FOREIGN KEY ("payslipId") REFERENCES "Payslip"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "PayrollAdjustment" (
  "id" TEXT NOT NULL,
  "payslipId" TEXT NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "reason" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PayrollAdjustment_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "PayrollAdjustment" ADD CONSTRAINT "PayrollAdjustment_payslipId_fkey" FOREIGN KEY ("payslipId") REFERENCES "Payslip"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
