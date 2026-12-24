-- CreateEnum
CREATE TYPE "SundayWorkScope" AS ENUM ('ALL_EMPLOYEES', 'SELECTED_DEPARTMENTS');

-- CreateEnum
CREATE TYPE "SundayWorkStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "Attendance" ADD COLUMN "isUnexpectedSundayPunch" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "SundayWorkProposal" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "scope" "SundayWorkScope" NOT NULL,
    "status" "SundayWorkStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT NOT NULL,
    "proposedById" TEXT NOT NULL,
    "proposedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "decisionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SundayWorkProposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SundayWorkProposalDepartment" (
    "id" TEXT NOT NULL,
    "proposalId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,

    CONSTRAINT "SundayWorkProposalDepartment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SundayWorkProposal_date_status_idx" ON "SundayWorkProposal"("date", "status");

-- CreateIndex
CREATE INDEX "SundayWorkProposal_status_idx" ON "SundayWorkProposal"("status");

-- CreateIndex
CREATE UNIQUE INDEX "SundayWorkProposalDepartment_proposalId_departmentId_key" ON "SundayWorkProposalDepartment"("proposalId", "departmentId");

-- CreateIndex
CREATE INDEX "SundayWorkProposalDepartment_departmentId_idx" ON "SundayWorkProposalDepartment"("departmentId");

-- AddForeignKey
ALTER TABLE "SundayWorkProposal" ADD CONSTRAINT "SundayWorkProposal_proposedById_fkey" FOREIGN KEY ("proposedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SundayWorkProposal" ADD CONSTRAINT "SundayWorkProposal_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SundayWorkProposalDepartment" ADD CONSTRAINT "SundayWorkProposalDepartment_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "SundayWorkProposal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SundayWorkProposalDepartment" ADD CONSTRAINT "SundayWorkProposalDepartment_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
