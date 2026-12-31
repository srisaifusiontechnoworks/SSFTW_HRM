-- CreateEnum
CREATE TYPE "UninformedAbsenceStatus" AS ENUM ('PENDING', 'RESOLVED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "UninformedAbsenceSource" AS ENUM ('AUTO_MIDPOINT', 'MANUAL');

-- AlterTable
ALTER TABLE "UninformedAbsence" ADD COLUMN     "dismissalReason" TEXT,
ADD COLUMN     "midpointAt" TIMESTAMP(3),
ADD COLUMN     "routingError" TEXT,
ADD COLUMN     "routingStatus" TEXT,
ADD COLUMN     "shiftId" TEXT,
ADD COLUMN     "source" "UninformedAbsenceSource" NOT NULL DEFAULT 'MANUAL',
ADD COLUMN     "status" "UninformedAbsenceStatus" NOT NULL DEFAULT 'RESOLVED',
ALTER COLUMN "decision" DROP NOT NULL,
ALTER COLUMN "decidedById" DROP NOT NULL,
ALTER COLUMN "decidedAt" DROP NOT NULL;

-- AlterTable
ALTER TABLE "UninformedAbsenceDay" ADD COLUMN     "clDays" DECIMAL(4,2) NOT NULL DEFAULT 0,
ALTER COLUMN "lopDays" SET DEFAULT 0;

-- CreateIndex
CREATE INDEX "UninformedAbsence_status_startDate_endDate_idx" ON "UninformedAbsence"("status", "startDate", "endDate");
