-- CreateTable
CREATE TABLE "DesignationReportingRule" (
    "id" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "childDesignationId" TEXT NOT NULL,
    "parentDesignationId" TEXT,
    "reportsToHr" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DesignationReportingRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeReportingAssignment" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "managerEmployeeId" TEXT,
    "reportsToHr" BOOLEAN NOT NULL DEFAULT false,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effectiveTo" TIMESTAMP(3),
    "reason" TEXT NOT NULL,
    "assignedByUserId" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmployeeReportingAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DesignationReportingRule_departmentId_childDesignationId_parentDesignationId_key" ON "DesignationReportingRule"("departmentId", "childDesignationId", "parentDesignationId");

-- Partial unique index to prevent duplicate direct-HR rules (where parentDesignationId IS NULL)
CREATE UNIQUE INDEX "DesignationReportingRule_direct_hr_unique_idx" ON "DesignationReportingRule"("departmentId", "childDesignationId") WHERE "parentDesignationId" IS NULL AND "isActive" = true;

-- CreateIndex
CREATE INDEX "DesignationReportingRule_departmentId_childDesignationId_isActive_idx" ON "DesignationReportingRule"("departmentId", "childDesignationId", "isActive");

-- Partial unique index to enforce at most one active formal reporting assignment per employee
CREATE UNIQUE INDEX "EmployeeReportingAssignment_active_employee_unique_idx" ON "EmployeeReportingAssignment"("employeeId") WHERE "isActive" = true;

-- CreateIndex
CREATE INDEX "EmployeeReportingAssignment_employeeId_isActive_idx" ON "EmployeeReportingAssignment"("employeeId", "isActive");

-- CreateIndex
CREATE INDEX "EmployeeReportingAssignment_managerEmployeeId_isActive_idx" ON "EmployeeReportingAssignment"("managerEmployeeId", "isActive");
