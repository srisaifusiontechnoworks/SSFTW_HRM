-- Allow multiple deduction types (e.g., 0.5 CL + 0.5 LOP) on the same LeaveRequestDay date
DROP INDEX "LeaveRequestDay_leaveRequestId_date_key";
CREATE UNIQUE INDEX "LeaveRequestDay_leaveRequestId_date_deductionType_key" ON "LeaveRequestDay"("leaveRequestId", "date", "deductionType");
