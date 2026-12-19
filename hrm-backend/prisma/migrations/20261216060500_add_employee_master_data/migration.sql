-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE', 'OTHER');

-- CreateEnum
CREATE TYPE "MaritalStatus" AS ENUM ('SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED');

-- CreateEnum
CREATE TYPE "EmploymentType" AS ENUM ('FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN');

-- CreateEnum
CREATE TYPE "IdentityVerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "DocumentCategory" AS ENUM ('PHOTO', 'IDENTITY', 'EDUCATION', 'EMPLOYMENT');

-- AlterTable
ALTER TABLE "Employee" ADD COLUMN     "address" TEXT,
ADD COLUMN     "bloodGroup" TEXT,
ADD COLUMN     "dateOfBirth" DATE,
ADD COLUMN     "emergencyContactName" TEXT,
ADD COLUMN     "emergencyContactPhone" TEXT,
ADD COLUMN     "employmentType" "EmploymentType" NOT NULL DEFAULT 'FULL_TIME',
ADD COLUMN     "gender" "Gender",
ADD COLUMN     "maritalStatus" "MaritalStatus";

-- CreateTable
CREATE TABLE "EmployeeGuardian" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "priority" INTEGER NOT NULL,
    "fullName" TEXT NOT NULL,
    "relationship" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "address" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeeGuardian_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeIdentity" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "panEncrypted" TEXT,
    "panMasked" TEXT,
    "panHash" TEXT,
    "aadhaarEncrypted" TEXT,
    "aadhaarMasked" TEXT,
    "aadhaarHash" TEXT,
    "verificationStatus" "IdentityVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "verifiedById" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeeIdentity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeDocument" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "category" "DocumentCategory" NOT NULL,
    "title" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "checksum" TEXT,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmployeeDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EmployeeGuardian_employeeId_idx" ON "EmployeeGuardian"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeGuardian_employeeId_priority_key" ON "EmployeeGuardian"("employeeId", "priority");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeIdentity_employeeId_key" ON "EmployeeIdentity"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeIdentity_panHash_key" ON "EmployeeIdentity"("panHash");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeIdentity_aadhaarHash_key" ON "EmployeeIdentity"("aadhaarHash");

-- CreateIndex
CREATE INDEX "EmployeeIdentity_verificationStatus_idx" ON "EmployeeIdentity"("verificationStatus");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeDocument_storageKey_key" ON "EmployeeDocument"("storageKey");

-- CreateIndex
CREATE INDEX "EmployeeDocument_employeeId_category_idx" ON "EmployeeDocument"("employeeId", "category");

-- AddForeignKey
ALTER TABLE "EmployeeGuardian" ADD CONSTRAINT "EmployeeGuardian_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeIdentity" ADD CONSTRAINT "EmployeeIdentity_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeIdentity" ADD CONSTRAINT "EmployeeIdentity_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeDocument" ADD CONSTRAINT "EmployeeDocument_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeDocument" ADD CONSTRAINT "EmployeeDocument_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Sequence for atomic employeeCode generation
CREATE SEQUENCE IF NOT EXISTS employee_code_seq START WITH 1001;

-- Restrict guardian priority to 1 or 2
ALTER TABLE "EmployeeGuardian" ADD CONSTRAINT "EmployeeGuardian_priority_check" CHECK ("priority" IN (1, 2));
