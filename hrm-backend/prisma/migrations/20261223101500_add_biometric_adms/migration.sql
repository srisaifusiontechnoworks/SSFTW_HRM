-- CreateEnum
CREATE TYPE "BiometricSyncStatus" AS ENUM ('RECEIVED', 'PARSED', 'PARTIAL', 'FAILED');

-- CreateEnum
CREATE TYPE "BiometricPunchStatus" AS ENUM ('PENDING', 'FORWARDED', 'FAILED', 'IGNORED');

-- CreateTable
CREATE TABLE "BiometricDevice" (
    "id" TEXT NOT NULL,
    "serialNumber" TEXT NOT NULL,
    "deviceName" TEXT,
    "ipAddress" TEXT,
    "firmwareVersion" TEXT,
    "pushVersion" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastSeenAt" TIMESTAMP(3),
    "lastSyncAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BiometricDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BiometricRawPunch" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "serialNumber" TEXT NOT NULL,
    "deviceUserPin" TEXT NOT NULL,
    "punchTime" TIMESTAMP(3) NOT NULL,
    "rawTimestamp" TEXT NOT NULL,
    "verifyMode" INTEGER,
    "attState" INTEGER,
    "workCode" TEXT,
    "rawLine" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "processingStatus" "BiometricPunchStatus" NOT NULL DEFAULT 'PENDING',
    "processingError" TEXT,
    "forwardedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BiometricRawPunch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BiometricSyncLog" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "serialNumber" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "tableType" TEXT,
    "totalRecords" INTEGER NOT NULL DEFAULT 0,
    "insertedCount" INTEGER NOT NULL DEFAULT 0,
    "duplicateCount" INTEGER NOT NULL DEFAULT 0,
    "malformedCount" INTEGER NOT NULL DEFAULT 0,
    "status" "BiometricSyncStatus" NOT NULL,
    "errorMessage" TEXT,
    "sourceIp" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BiometricSyncLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BiometricDevice_serialNumber_key" ON "BiometricDevice"("serialNumber");

-- CreateIndex
CREATE UNIQUE INDEX "BiometricRawPunch_idempotencyKey_key" ON "BiometricRawPunch"("idempotencyKey");

-- CreateIndex
CREATE INDEX "BiometricRawPunch_serialNumber_punchTime_idx" ON "BiometricRawPunch"("serialNumber", "punchTime");

-- CreateIndex
CREATE INDEX "BiometricRawPunch_processingStatus_idx" ON "BiometricRawPunch"("processingStatus");

-- CreateIndex
CREATE INDEX "BiometricRawPunch_deviceUserPin_idx" ON "BiometricRawPunch"("deviceUserPin");

-- CreateIndex
CREATE INDEX "BiometricSyncLog_serialNumber_createdAt_idx" ON "BiometricSyncLog"("serialNumber", "createdAt");

-- AddForeignKey
ALTER TABLE "BiometricRawPunch" ADD CONSTRAINT "BiometricRawPunch_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "BiometricDevice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BiometricSyncLog" ADD CONSTRAINT "BiometricSyncLog_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "BiometricDevice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
