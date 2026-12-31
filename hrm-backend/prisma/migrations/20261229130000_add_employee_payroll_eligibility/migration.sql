-- AlterTable
ALTER TABLE "Employee" ADD COLUMN     "payrollEligibilityUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "payrollEligibilityUpdatedById" TEXT,
ADD COLUMN     "payrollEligible" BOOLEAN NOT NULL DEFAULT false;
