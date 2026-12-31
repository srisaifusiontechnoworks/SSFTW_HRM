-- AlterTable
ALTER TABLE "AttendanceRequest" ADD COLUMN "punchId" TEXT;

-- CreateIndex
CREATE INDEX "AttendanceRequest_punchId_idx" ON "AttendanceRequest"("punchId");

-- AddForeignKey
ALTER TABLE "AttendanceRequest" ADD CONSTRAINT "AttendanceRequest_punchId_fkey" FOREIGN KEY ("punchId") REFERENCES "AttendancePunch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
