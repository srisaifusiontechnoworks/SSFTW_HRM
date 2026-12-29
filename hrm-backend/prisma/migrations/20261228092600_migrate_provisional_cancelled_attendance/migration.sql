-- Safely transition previously cancelled provisional overnight rows from ABSENT to CANCELLED
UPDATE "Attendance"
SET "status" = 'CANCELLED'
WHERE "status" = 'ABSENT'
  AND "notes" LIKE '%[PROVISIONAL_CANCELLED]%';
