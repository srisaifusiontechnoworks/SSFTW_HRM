-- CreateEnum
CREATE TYPE "MachineStatus" AS ENUM ('RUNNING', 'IDLE', 'MAINTENANCE', 'BREAKDOWN');

-- CreateEnum
CREATE TYPE "ProductionTaskStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'ON_HOLD');

-- CreateEnum
CREATE TYPE "IssuePriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "IssueStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');

-- CreateTable
CREATE TABLE "WorkCentre" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "supervisorId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkCentre_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Machine" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "location" TEXT,
    "workCentreId" TEXT NOT NULL,
    "status" "MachineStatus" NOT NULL DEFAULT 'IDLE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Machine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductionTask" (
    "id" TEXT NOT NULL,
    "taskCode" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "workCentreId" TEXT NOT NULL,
    "machineId" TEXT,
    "assignedEmployeeId" TEXT,
    "plannedQty" INTEGER NOT NULL,
    "completedQty" INTEGER NOT NULL DEFAULT 0,
    "status" "ProductionTaskStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductionTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OperationalIssue" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "workCentreId" TEXT NOT NULL,
    "machineId" TEXT,
    "reportedById" TEXT,
    "assignedToId" TEXT,
    "priority" "IssuePriority" NOT NULL DEFAULT 'MEDIUM',
    "status" "IssueStatus" NOT NULL DEFAULT 'OPEN',
    "resolutionNotes" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OperationalIssue_pkey" PRIMARY KEY ("id")
);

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

-- CreateTable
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

-- CreateIndex
CREATE UNIQUE INDEX "WorkCentre_code_key" ON "WorkCentre"("code");

-- CreateIndex
CREATE INDEX "WorkCentre_departmentId_idx" ON "WorkCentre"("departmentId");

-- CreateIndex
CREATE INDEX "WorkCentre_supervisorId_idx" ON "WorkCentre"("supervisorId");

-- CreateIndex
CREATE UNIQUE INDEX "Machine_code_key" ON "Machine"("code");

-- CreateIndex
CREATE INDEX "Machine_workCentreId_idx" ON "Machine"("workCentreId");

-- CreateIndex
CREATE INDEX "Machine_status_idx" ON "Machine"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionTask_taskCode_key" ON "ProductionTask"("taskCode");

-- CreateIndex
CREATE INDEX "ProductionTask_workCentreId_idx" ON "ProductionTask"("workCentreId");

-- CreateIndex
CREATE INDEX "ProductionTask_machineId_idx" ON "ProductionTask"("machineId");

-- CreateIndex
CREATE INDEX "ProductionTask_assignedEmployeeId_idx" ON "ProductionTask"("assignedEmployeeId");

-- CreateIndex
CREATE INDEX "ProductionTask_status_idx" ON "ProductionTask"("status");

-- CreateIndex
CREATE INDEX "OperationalIssue_workCentreId_idx" ON "OperationalIssue"("workCentreId");

-- CreateIndex
CREATE INDEX "OperationalIssue_machineId_idx" ON "OperationalIssue"("machineId");

-- CreateIndex
CREATE INDEX "OperationalIssue_status_idx" ON "OperationalIssue"("status");

-- CreateIndex
CREATE INDEX "OperationalIssue_priority_idx" ON "OperationalIssue"("priority");

-- CreateIndex
CREATE INDEX "SalaryStructure_employeeId_isActive_effectiveFrom_idx" ON "SalaryStructure"("employeeId", "isActive", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "SalaryStructure_employeeId_version_key" ON "SalaryStructure"("employeeId", "version");

-- CreateIndex
CREATE INDEX "PayrollConfig_isActive_effectiveFrom_idx" ON "PayrollConfig"("isActive", "effectiveFrom");

-- AddForeignKey
ALTER TABLE "Machine" ADD CONSTRAINT "Machine_workCentreId_fkey" FOREIGN KEY ("workCentreId") REFERENCES "WorkCentre"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionTask" ADD CONSTRAINT "ProductionTask_workCentreId_fkey" FOREIGN KEY ("workCentreId") REFERENCES "WorkCentre"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionTask" ADD CONSTRAINT "ProductionTask_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationalIssue" ADD CONSTRAINT "OperationalIssue_workCentreId_fkey" FOREIGN KEY ("workCentreId") REFERENCES "WorkCentre"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationalIssue" ADD CONSTRAINT "OperationalIssue_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine"("id") ON DELETE SET NULL ON UPDATE CASCADE;
