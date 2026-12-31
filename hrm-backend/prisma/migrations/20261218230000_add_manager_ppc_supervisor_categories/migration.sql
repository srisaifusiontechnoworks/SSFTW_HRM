-- Add unified organizational role categories (retaining PRODUCTION_MANAGER temporarily)
ALTER TYPE "UserCategory" ADD VALUE IF NOT EXISTS 'MANAGER';
ALTER TYPE "UserCategory" ADD VALUE IF NOT EXISTS 'PPC';
ALTER TYPE "UserCategory" ADD VALUE IF NOT EXISTS 'SUPERVISOR';
