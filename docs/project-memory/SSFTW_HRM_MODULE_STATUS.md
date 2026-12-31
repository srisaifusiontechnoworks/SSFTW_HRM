# SSFTW_HRM — Module-by-Module Status Matrix

> **Allowed Statuses**: `NOT STARTED`, `IN PROGRESS`, `IMPLEMENTED`, `TESTED`, `UAT VERIFIED`, `PRODUCTION DEPLOYED`, `BLOCKED`, `NOT VERIFIED`.

| Module | Backend | Frontend | Database | Automated Tests | Manual UAT |
| --- | --- | --- | --- | --- | --- |
| Auth & Central RBAC | `IMPLEMENTED` | `IMPLEMENTED` | `IMPLEMENTED` | `TESTED` | `NOT VERIFIED` (SUPERVISOR/EMPLOYEE Payroll UAT failures open) |
| Employees, Depts & Designations | `IMPLEMENTED` | `IMPLEMENTED` | `IMPLEMENTED` | `TESTED` | `UAT VERIFIED` (Leave UAT) |
| Attendance & Shift (Dev1) | `IMPLEMENTED` | `IMPLEMENTED` | `IMPLEMENTED` | `TESTED` (`attendance-ledger.service.spec.ts` 3/3) | `NOT VERIFIED` |
| Biometric ADMS (F09) | `IMPLEMENTED` | `NOT STARTED` (raw receiver only) | `IMPLEMENTED` | `TESTED` | `UAT VERIFIED` (519 raw punches received from `NYU7254100357`) |
| Leave Management | `IMPLEMENTED` | `IMPLEMENTED` | `IMPLEMENTED` | `TESTED` (106/106 unit, 28/28 E2E) | `UAT VERIFIED` (`CLOSED` in `CURRENT_PHASE.md`) |
| Overtime Management | `IMPLEMENTED` | `IMPLEMENTED` | `IMPLEMENTED` | `TESTED` | `NOT VERIFIED` |
| Advance & Loan Management | `IMPLEMENTED` | `IMPLEMENTED` | `IMPLEMENTED` | `TESTED` | `NOT VERIFIED` |
| Payroll Management | `IMPLEMENTED` | `IMPLEMENTED` | `IN PROGRESS` (`20261224183000_add_payroll_recovery_allocation` pending) | `TESTED` (`payroll.service.spec.ts` 10/10) | `BLOCKED` (EMPLOYEE/SUPERVISOR UAT issues + pending migration) |
| Production Ops (`production`) | `IMPLEMENTED` | `IMPLEMENTED` | `IMPLEMENTED` | `NOT VERIFIED` | `BLOCKED` (`SUPERVISOR` missing `production:read` in `backfill-user-roles.ts`) |
| Web Push Notifications | `IMPLEMENTED` | `IMPLEMENTED` | `IMPLEMENTED` | `TESTED` | `BLOCKED` (VAPID keys unconfigured; in-app works) |
| CRM & Sales (Phase 4) | `NOT STARTED` | `NOT STARTED` | `NOT STARTED` | `NOT STARTED` | `NOT STARTED` |
| Inventory & Purchase (Phase 5) | `NOT STARTED` | `NOT STARTED` | `NOT STARTED` | `NOT STARTED` | `NOT STARTED` |
