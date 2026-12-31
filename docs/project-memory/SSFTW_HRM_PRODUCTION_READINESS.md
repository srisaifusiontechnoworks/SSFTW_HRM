# SSFTW_HRM — Production Readiness Checklist

---

## 1. Database & Migration Gate
- [ ] Apply pending migration `20261224183000_add_payroll_recovery_allocation` after backup.
- [ ] Verify `prisma migrate status` reports 0 pending migrations.
- [ ] Confirm `hrm_leave_e2e_test` isolation guard in `scripts/provision-uat.ts` remains intact (`DECISIONS.md`).

## 2. Security & RBAC Gate
- [ ] Resolve `EMPLOYEE` Payroll and `SUPERVISOR` all-tabs permission mismatches without granting blanket permissions.
- [ ] Verify explicit `UserPermission.granted = false` deny precedence across all modules.
- [ ] Confirm `UAT_DEFAULT_PASSWORD` and JWT secrets are externalized in environment variables.

## 3. Testing & Build Gate
- [ ] Backend TypeScript: `npx tsc --noEmit` (0 errors).
- [ ] Backend Unit & E2E Suites: `npm test` and `npm run test:e2e`.
- [ ] Frontend Build & Lint: `npm run build` and `npm run lint` (0 errors).

## 4. Manual UAT & Rollback Gate
- [ ] Complete manual UAT for `EMPLOYEE` Payroll, `SUPERVISOR` portal, `HR` Payroll Run, and `CEO` Payroll Approval.
- [ ] Take full PostgreSQL `pg_dump` backup before any production/UAT migration.
