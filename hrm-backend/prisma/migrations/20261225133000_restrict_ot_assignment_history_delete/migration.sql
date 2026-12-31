-- DropForeignKey
ALTER TABLE "OvertimeAssignmentHistory" DROP CONSTRAINT "OvertimeAssignmentHistory_overtimeRequestId_fkey";

-- AddForeignKey
ALTER TABLE "OvertimeAssignmentHistory" ADD CONSTRAINT "OvertimeAssignmentHistory_overtimeRequestId_fkey" FOREIGN KEY ("overtimeRequestId") REFERENCES "OvertimeRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
