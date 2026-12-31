-- AlterTable
ALTER TABLE "Employee" ADD COLUMN "assignedHrId" TEXT;

-- CreateIndex
CREATE INDEX "Employee_assignedHrId_idx" ON "Employee"("assignedHrId");

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_assignedHrId_fkey" FOREIGN KEY ("assignedHrId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
