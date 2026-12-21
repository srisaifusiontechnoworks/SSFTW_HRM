-- Retire legacy PRODUCTION_MANAGER from UserCategory enum, mapping any existing rows to MANAGER
CREATE TYPE "UserCategory_new" AS ENUM ('CEO', 'CIO', 'MANAGER', 'PPC', 'SUPERVISOR', 'HR', 'EMPLOYEE');

ALTER TABLE "User"
  ALTER COLUMN "category" TYPE "UserCategory_new"
  USING (
    CASE
      WHEN "category"::text = 'PRODUCTION_MANAGER' THEN 'MANAGER'
      ELSE "category"::text
    END
  )::"UserCategory_new";

DROP TYPE "UserCategory";
ALTER TYPE "UserCategory_new" RENAME TO "UserCategory";
