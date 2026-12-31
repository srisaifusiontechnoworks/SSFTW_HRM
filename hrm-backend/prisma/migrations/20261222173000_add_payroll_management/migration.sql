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
