-- CreateTable
CREATE TABLE "SupervisorPpcAssignment" (
    "id" TEXT NOT NULL,
    "supervisorUserId" TEXT NOT NULL,
    "ppcUserId" TEXT NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effectiveTo" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "assignedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupervisorPpcAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PpcManagerAssignment" (
    "id" TEXT NOT NULL,
    "ppcUserId" TEXT NOT NULL,
    "managerUserId" TEXT NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effectiveTo" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "assignedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PpcManagerAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupervisorReassignmentRequest" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "fromSupervisorUserId" TEXT,
    "toSupervisorUserId" TEXT NOT NULL,
    "initiatedByUserId" TEXT NOT NULL,
    "initiatorCategory" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "managerApprovedById" TEXT,
    "managerApprovedAt" TIMESTAMP(3),
    "hrApprovedById" TEXT,
    "hrApprovedAt" TIMESTAMP(3),
    "executiveApprovedById" TEXT,
    "executiveApprovedAt" TIMESTAMP(3),
    "rejectedById" TEXT,
    "rejectedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupervisorReassignmentRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SupervisorPpcAssignment_supervisorUserId_isActive_idx" ON "SupervisorPpcAssignment"("supervisorUserId", "isActive");
CREATE INDEX "SupervisorPpcAssignment_ppcUserId_isActive_idx" ON "SupervisorPpcAssignment"("ppcUserId", "isActive");
CREATE INDEX "PpcManagerAssignment_ppcUserId_isActive_idx" ON "PpcManagerAssignment"("ppcUserId", "isActive");
CREATE INDEX "PpcManagerAssignment_managerUserId_isActive_idx" ON "PpcManagerAssignment"("managerUserId", "isActive");
CREATE INDEX "SupervisorReassignmentRequest_employeeId_status_idx" ON "SupervisorReassignmentRequest"("employeeId", "status");
CREATE INDEX "SupervisorReassignmentRequest_status_idx" ON "SupervisorReassignmentRequest"("status");
