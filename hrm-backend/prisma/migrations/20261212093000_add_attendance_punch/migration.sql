-- CreateEnum
CREATE TYPE "PunchType" AS ENUM ('CHECK_IN', 'CHECK_OUT');

-- CreateEnum
CREATE TYPE "PunchSource" AS ENUM ('MANUAL', 'CSV_IMPORT', 'BIOMETRIC');

-- CreateTable
CREATE TABLE "AttendancePunch" (
    "id" TEXT NOT NULL,
    "attendanceId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "punchTime" TIMESTAMP(3) NOT NULL,
    "punchType" "PunchType" NOT NULL,
    "source" "PunchSource" NOT NULL DEFAULT 'MANUAL',
    "deviceId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttendancePunch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AttendancePunch_attendanceId_idx" ON "AttendancePunch"("attendanceId");

-- CreateIndex
CREATE INDEX "AttendancePunch_employeeId_punchTime_idx" ON "AttendancePunch"("employeeId", "punchTime");

-- CreateIndex
CREATE UNIQUE INDEX "AttendancePunch_employeeId_punchTime_punchType_key" ON "AttendancePunch"("employeeId", "punchTime", "punchType");

-- AddForeignKey
ALTER TABLE "AttendancePunch" ADD CONSTRAINT "AttendancePunch_attendanceId_fkey" FOREIGN KEY ("attendanceId") REFERENCES "Attendance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendancePunch" ADD CONSTRAINT "AttendancePunch_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

