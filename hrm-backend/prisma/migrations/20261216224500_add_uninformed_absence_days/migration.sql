-- CreateTable
CREATE TABLE "UninformedAbsenceDay" (
    "id" TEXT NOT NULL,
    "uninformedAbsenceId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "lopDays" DECIMAL(4,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UninformedAbsenceDay_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UninformedAbsenceDay_date_idx" ON "UninformedAbsenceDay"("date");

-- CreateIndex
CREATE UNIQUE INDEX "UninformedAbsenceDay_uninformedAbsenceId_date_key" ON "UninformedAbsenceDay"("uninformedAbsenceId", "date");

-- AddForeignKey
ALTER TABLE "UninformedAbsenceDay" ADD CONSTRAINT "UninformedAbsenceDay_uninformedAbsenceId_fkey" FOREIGN KEY ("uninformedAbsenceId") REFERENCES "UninformedAbsence"("id") ON DELETE CASCADE ON UPDATE CASCADE;
