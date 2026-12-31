# SSFTW_HRM — Open Issues & Blockers

---

## P0 — Critical / Blocking Live UAT

1. **SUPERVISOR All-Tabs Insufficient Permission** (`VERIFIED IN CURRENT SOURCE`)
   - **Evidence**:
     - `hrm-backend/scripts/backfill-user-roles.ts`: `SUPERVISOR` role permissions omit `production:read` and `production:manage`, yet `ProductionOpsLayout` exposes `/supervisor/allocation`, `/supervisor/machines`, and `/supervisor/issues` which call `ProductionController` (`@Permissions('production:read')`).
     - `hrm-frontend/src/pages/supervisor/dashboard/SupervisorDashboardPage.tsx`: checks `if (user.category !== 'MANAGER')` and skips dashboard loading.
     - `hrm-frontend/src/pages/supervisor/team/SupervisorTeamPage.tsx`: calls `fetchEmployees()` (`GET /employees`).
   - **Next Action**: Complete end-to-end trace of all SUPERVISOR tabs and DB `UserRole`/`UserPermission` records, then apply least-privilege fixes.

2. **EMPLOYEE Payroll Insufficient Permission** (`REPORTED IN ANTIGRAVITY HISTORY` / `VERIFIED IN CURRENT SOURCE`)
   - **Evidence**: `EmployeePayrollPage.tsx` calls `GET /payroll/my-payslips` (`@Permissions('self_payslip:read')`). Needs DB verification of the test employee's `UserRole` and `UserPermission` overrides.

3. **Pending Migration `20261224183000_add_payroll_recovery_allocation`** (`VERIFIED IN CURRENT SOURCE`)
   - **Evidence**: Migration directory exists in `hrm-backend/prisma/migrations/` and is unapplied to `hrm_leave_e2e_test`.

---

## P1 — High Priority

4. **Browser Web Push Notification Configuration (Task 2.8)** (`VERIFIED IN CURRENT SOURCE` — `CURRENT_PHASE.md`)
   - `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` are not configured in dev/UAT.

5. **Biometric F09 Attendance Integration Policy** (`REPORTED IN ANTIGRAVITY HISTORY`)
   - 519 raw punches have `attState = 255` and 23 unmapped PINs (only PIN `999` mapped to `UAT_EMP_CYBERER`).

---

## P2 — Medium / Non-Blocking

6. **Frontend Component Testing Infrastructure**: Vitest/RTL not installed in `hrm-frontend` (`CURRENT_PHASE.md`).
7. **Legacy `LeavesPage.tsx`**: Retained for rollback (`CURRENT_PHASE.md`).
