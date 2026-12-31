-- CreateTable
CREATE TABLE "BiometricUserMapping" (
    "id" TEXT NOT NULL,
    "serialNumber" TEXT NOT NULL,
    "deviceUserPin" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BiometricUserMapping_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BiometricUserMapping_serialNumber_deviceUserPin_key" ON "BiometricUserMapping"("serialNumber", "deviceUserPin");

-- CreateIndex
CREATE INDEX "BiometricUserMapping_employeeId_idx" ON "BiometricUserMapping"("employeeId");

-- AddForeignKey
ALTER TABLE "BiometricUserMapping" ADD CONSTRAINT "BiometricUserMapping_serialNumber_fkey" FOREIGN KEY ("serialNumber") REFERENCES "BiometricDevice"("serialNumber") ON DELETE RESTRICT ON UPDATE CASCADE;
