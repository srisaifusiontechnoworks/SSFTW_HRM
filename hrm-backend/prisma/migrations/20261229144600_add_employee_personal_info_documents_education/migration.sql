-- CreateEnum
CREATE TYPE "DocumentReviewStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "AddressType" AS ENUM ('PERMANENT', 'TEMPORARY');

-- CreateEnum
CREATE TYPE "DocumentSubType" AS ENUM (
  'PHOTOGRAPH',
  'PAN_CARD',
  'AADHAAR_CARD',
  'ADDRESS_PROOF_EB',
  'ADDRESS_PROOF_RENTAL',
  'ADDRESS_PROOF_GAS',
  'ADDRESS_PROOF_TELEPHONE',
  'ADDRESS_PROOF_OTHER',
  'EDUCATION_CERTIFICATE',
  'OFFER_LETTER',
  'APPOINTMENT_LETTER',
  'OTHER'
);

-- AlterTable
ALTER TABLE "Employee"
  ADD COLUMN "permanentAddressLine1" TEXT,
  ADD COLUMN "permanentAddressLine2" TEXT,
  ADD COLUMN "permanentLandmark" TEXT,
  ADD COLUMN "permanentCountry" TEXT,
  ADD COLUMN "permanentState" TEXT,
  ADD COLUMN "permanentDistrict" TEXT,
  ADD COLUMN "permanentCity" TEXT,
  ADD COLUMN "permanentPinCode" TEXT,
  ADD COLUMN "sameAsPermanentAddress" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "temporaryAddressLine1" TEXT,
  ADD COLUMN "temporaryAddressLine2" TEXT,
  ADD COLUMN "temporaryLandmark" TEXT,
  ADD COLUMN "temporaryCountry" TEXT,
  ADD COLUMN "temporaryState" TEXT,
  ADD COLUMN "temporaryDistrict" TEXT,
  ADD COLUMN "temporaryCity" TEXT,
  ADD COLUMN "temporaryPinCode" TEXT,
  ADD COLUMN "educationEnabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "EmployeeDocument"
  ADD COLUMN "subType" "DocumentSubType",
  ADD COLUMN "addressType" "AddressType",
  ADD COLUMN "documentGroupId" TEXT,
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "isCurrent" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "previousVersionId" TEXT,
  ADD COLUMN "reviewStatus" "DocumentReviewStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "reviewedById" TEXT,
  ADD COLUMN "reviewedAt" TIMESTAMP(3),
  ADD COLUMN "reviewReason" TEXT;

-- CreateTable
CREATE TABLE "EducationConfig" (
  "id" TEXT NOT NULL,
  "departmentId" TEXT,
  "designationId" TEXT,
  "isEnabled" BOOLEAN NOT NULL DEFAULT true,
  "fieldsConfig" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "EducationConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeEducation" (
  "id" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "qualification" TEXT,
  "institution" TEXT,
  "boardOrUniversity" TEXT,
  "passingYear" INTEGER,
  "gradeOrPercentage" TEXT,
  "specialization" TEXT,
  "customFields" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "EmployeeEducation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeDocumentAcknowledgement" (
  "id" TEXT NOT NULL,
  "documentId" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "acknowledgedByUserId" TEXT NOT NULL,
  "typedSignature" TEXT NOT NULL,
  "consentAccepted" BOOLEAN NOT NULL DEFAULT true,
  "documentChecksum" TEXT NOT NULL,
  "documentVersion" INTEGER NOT NULL DEFAULT 1,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "acknowledgedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "EmployeeDocumentAcknowledgement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EmployeeDocument_employeeId_isCurrent_category_idx" ON "EmployeeDocument"("employeeId", "isCurrent", "category");

-- CreateIndex
CREATE INDEX "EmployeeDocument_documentGroupId_version_idx" ON "EmployeeDocument"("documentGroupId", "version");

-- CreateIndex
CREATE INDEX "EducationConfig_departmentId_idx" ON "EducationConfig"("departmentId");

-- CreateIndex
CREATE INDEX "EducationConfig_designationId_idx" ON "EducationConfig"("designationId");

-- CreateIndex
CREATE UNIQUE INDEX "EducationConfig_departmentId_designationId_key" ON "EducationConfig"("departmentId", "designationId");

-- CreateIndex
CREATE INDEX "EmployeeEducation_employeeId_idx" ON "EmployeeEducation"("employeeId");

-- CreateIndex
CREATE INDEX "EmployeeDocumentAcknowledgement_employeeId_idx" ON "EmployeeDocumentAcknowledgement"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeDocumentAcknowledgement_documentId_employeeId_key" ON "EmployeeDocumentAcknowledgement"("documentId", "employeeId");

-- AddForeignKey
ALTER TABLE "EmployeeDocument" ADD CONSTRAINT "EmployeeDocument_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EducationConfig" ADD CONSTRAINT "EducationConfig_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EducationConfig" ADD CONSTRAINT "EducationConfig_designationId_fkey" FOREIGN KEY ("designationId") REFERENCES "Designation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeEducation" ADD CONSTRAINT "EmployeeEducation_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeDocumentAcknowledgement" ADD CONSTRAINT "EmployeeDocumentAcknowledgement_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "EmployeeDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeDocumentAcknowledgement" ADD CONSTRAINT "EmployeeDocumentAcknowledgement_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
