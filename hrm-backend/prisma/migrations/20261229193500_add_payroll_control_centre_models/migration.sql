-- CreateTable
CREATE TABLE "PayrollPaymentReversal" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "reversedById" TEXT NOT NULL,
    "reversedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollPaymentReversal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayslipVersion" (
    "id" TEXT NOT NULL,
    "payslipId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshotJson" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "isCurrent" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedAt" TIMESTAMP(3),

    CONSTRAINT "PayslipVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollQuery" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "payrollRunId" TEXT,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "assignedHrId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayrollQuery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollQueryMessage" (
    "id" TEXT NOT NULL,
    "queryId" TEXT NOT NULL,
    "senderUserId" TEXT NOT NULL,
    "senderCategory" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollQueryMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollCalendar" (
    "id" TEXT NOT NULL,
    "month" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "attendanceCutoff" DATE NOT NULL,
    "processingDate" DATE NOT NULL,
    "approvalDeadline" DATE NOT NULL,
    "expectedPaymentDate" DATE NOT NULL,
    "updatedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayrollCalendar_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PayrollPaymentReversal_idempotencyKey_key" ON "PayrollPaymentReversal"("idempotencyKey");
CREATE INDEX "PayrollPaymentReversal_paymentId_idx" ON "PayrollPaymentReversal"("paymentId");

-- CreateIndex
CREATE UNIQUE INDEX "PayslipVersion_payslipId_version_key" ON "PayslipVersion"("payslipId", "version");
CREATE INDEX "PayslipVersion_payslipId_isCurrent_idx" ON "PayslipVersion"("payslipId", "isCurrent");
CREATE UNIQUE INDEX "PayslipVersion_one_current_per_payslip"
ON "PayslipVersion" ("payslipId")
WHERE "isCurrent" = true;

-- CreateIndex
CREATE INDEX "PayrollQuery_employeeId_idx" ON "PayrollQuery"("employeeId");
CREATE INDEX "PayrollQuery_status_idx" ON "PayrollQuery"("status");

-- CreateIndex
CREATE INDEX "PayrollQueryMessage_queryId_idx" ON "PayrollQueryMessage"("queryId");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollCalendar_month_year_key" ON "PayrollCalendar"("month", "year");

-- AddForeignKey
ALTER TABLE "PayrollPaymentReversal" ADD CONSTRAINT "PayrollPaymentReversal_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "PayrollPayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayslipVersion" ADD CONSTRAINT "PayslipVersion_payslipId_fkey" FOREIGN KEY ("payslipId") REFERENCES "Payslip"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollQueryMessage" ADD CONSTRAINT "PayrollQueryMessage_queryId_fkey" FOREIGN KEY ("queryId") REFERENCES "PayrollQuery"("id") ON DELETE CASCADE ON UPDATE CASCADE;
