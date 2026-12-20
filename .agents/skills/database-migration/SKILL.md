---
name: database-migration
description: Safely design, validate, and apply Prisma schema changes and migrations in SSFTW_HRM without touching shared databases unapproved.
---

# Database Migration

1. Read `DECISIONS.md` and `CURRENT_PHASE.md` for database isolation rules before touching `hrm-backend/prisma/schema.prisma`.
2. Never reset, drop, or truncate the shared development database.
3. Validate schema changes with `npx prisma validate` and `npx prisma generate` before running migrations.
4. Target `hrm_leave_e2e_test` for isolated E2E/UAT verification.
