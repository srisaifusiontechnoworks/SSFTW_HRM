-- Add CIO to UserCategory enum (idempotent)
ALTER TYPE "UserCategory" ADD VALUE IF NOT EXISTS 'CIO';

-- CreateTable: DepartmentApprovalAuthority (department-level manager authority only)
CREATE TABLE IF NOT EXISTS "DepartmentApprovalAuthority" (
    "id" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "assignedById" TEXT NOT NULL,
    "reason" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "DepartmentApprovalAuthority_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DepartmentApprovalAuthority_departmentId_isActive_idx" ON "DepartmentApprovalAuthority"("departmentId", "isActive");
CREATE INDEX IF NOT EXISTS "DepartmentApprovalAuthority_userId_isActive_idx" ON "DepartmentApprovalAuthority"("userId", "isActive");

-- Partial unique indexes: at most one active direct supervisor per employee and one active manager per department
CREATE UNIQUE INDEX IF NOT EXISTS "EmployeeSupervisorAssignment_one_active_per_employee"
  ON "EmployeeSupervisorAssignment"("employeeId") WHERE "isActive" = true;

CREATE UNIQUE INDEX IF NOT EXISTS "DepartmentApprovalAuthority_one_active_per_dept"
  ON "DepartmentApprovalAuthority"("departmentId") WHERE "isActive" = true;

-- AddForeignKey
ALTER TABLE "DepartmentApprovalAuthority" ADD CONSTRAINT "DepartmentApprovalAuthority_departmentId_fkey"
  FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "DepartmentApprovalAuthority" ADD CONSTRAINT "DepartmentApprovalAuthority_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "DepartmentApprovalAuthority" ADD CONSTRAINT "DepartmentApprovalAuthority_assignedById_fkey"
  FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
