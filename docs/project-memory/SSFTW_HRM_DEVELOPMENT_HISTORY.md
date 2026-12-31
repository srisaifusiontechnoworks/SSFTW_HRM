# SSFTW_HRM — Development History

> **Note on History Sources**: Reconstructed from `git log` (`VERIFIED IN GIT HISTORY`), `CURRENT_PHASE.md` / `DECISIONS.md` (`VERIFIED IN CURRENT SOURCE`), and accessible Antigravity session summaries (`REPORTED IN ANTIGRAVITY HISTORY`). Earlier Antigravity chat transcripts outside the current session context are `UNKNOWN / NOT ACCESSIBLE` unless recorded in repo docs or brain artifacts.

---

## 1. Git Commit Timeline (`VERIFIED IN GIT HISTORY` on `feature/payroll`)

| Commit | Date / Milestone | Description |
| --- | --- | --- |
| `4561393` | 2026-12-18 | `release(hrm-v1): finalize Leave Management V1 with Dev1 integration (2026-12-18)` |
| `b77f779` | 2026-12-18 | `fix(security): correct role-based frontend route guards` |
| `0f7b511` | — | `chore: save Dev1 auth RBAC and attendance work` |
| `63e7791` | — | `Merge Developer 2 Leave V1 into integration` |
| `7ce2b50` | — | `Fix supervisor portal and integrate leave navigation` |
| `40539a4` | 2026-12-21 | `release(leave): Leave Management v2 - 2026-12-21` |
| `7422184` | — | `feat(attendance): complete attendance milestones A-C` |
| `34fc6f6` | — | `feat(overtime): complete Overtime v1 module` |
| `3cf1eaa` | — | `feat(advance): implement Advance Management v1` |
| `b11fb61` | — | `Merge Leave V2 integration with Attendance baseline` |
| `8f8fba7` | — | `feat(attendance): complete Attendance Calculation Engine (Steps A-E), Simulated Biometric UI, and Daily/Monthly Ledger` |
| `8cf121f` | — | `chore(checkpoint): save Payroll, Biometric, and Central RBAC before Attendance merge` |
| `c9478a7` | — | `merge: integrate Attendance and Shift management from Dev1` (current `HEAD`) |

---

## 2. Major Development Phases & Sessions (`REPORTED IN ANTIGRAVITY HISTORY`)

1. **ZKTeco F09 Biometric ADMS Receiver (Phase 1 – 1.6)**:
   - Implemented standalone ADMS/TA Push receiver (`biometric` module) for device `NYU7254100357` (`192.168.1.122` → `192.168.1.113`).
   - Hardened idempotency, applied `20261223101500_add_biometric_adms` and `20261223105500_add_biometric_user_mapping` to `hrm_leave_e2e_test`.
   - Verified 519 raw punches preserved; identified 23 distinct PINs and `attState = 255` (no explicit IN/OUT). Created `UAT_EMP_CYBERER` (`admin`, PIN `999`).
2. **Central Security & RBAC Remediation**:
   - Audited Overtime (18 endpoints), Advance (12 endpoints), Payroll, and Employee provisioning.
   - Produced `CENTRAL_SECURITY_REMEDIATION_CONTRACT.md` v1.3.
   - Provisioned `hrm_leave_e2e_test` via `scripts/backfill-user-roles.ts --apply` (7 Roles, 145 RolePermissions, 21 UserRoles).
3. **Attendance/Shift Merge (`c9478a7`)**:
   - Created checkpoint `8cf121f`, merged `origin/feature/attendance-wip`, resolved conflicts in `employees.service.ts`, `leaves.spec.ts`, `EmployeeProfilePage.tsx`, and fixed `AuthenticatedUser` test mocks.
   - Applied 26 Prisma migrations to `hrm_leave_e2e_test` (resolving `20261216052000_add_supervisor_user_category` and amending `20261222173000_add_payroll_management`).
4. **Advance & Payroll Completion**:
   - Fixed Advance earned-salary denominator using `AttendanceLedgerService.getEmployeePeriodSummary()`.
   - Implemented Payroll formulas, Advance/Loan `SINGLE_PAYMENT` & `MONTHLY_INSTALLMENT` recovery, `PayrollRecoveryAllocation` (pending migration `20261224183000_add_payroll_recovery_allocation`), and role-based Payroll pages (`HRPayrollPage`, `CEOPayrollPage`, `EmployeePayrollPage`).
   - Fixed `AttendanceLedgerService.getMonthlyLedger()` `totalDays` → `durationDays`/`clDays`/`lopDays`/`isHalfDay` (`TEST VERIFIED`).
