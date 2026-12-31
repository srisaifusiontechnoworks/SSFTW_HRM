# SSFTW_HRM — Architecture Reference

---

## 1. Backend Modules (`VERIFIED IN CURRENT SOURCE` — `hrm-backend/src/`)

| Module | Responsibility |
| --- | --- |
| `auth` | JWT authentication, `JwtAuthGuard`, `PermissionsGuard`, `@Permissions()`, `@CurrentUser()` |
| `users`, `roles` | User accounts, 7 `UserCategory` values, `Role`, `Permission`, `RolePermission`, `UserRole`, `UserPermission`, `UserDepartmentScope` |
| `departments`, `designations` | Organizational structure |
| `employees` | Employee master data, profiles, supervisor assignments |
| `shifts`, `attendance` | Shift definitions/assignments, attendance punches, `AttendanceLedgerService` (daily/monthly ledger, `getEmployeePeriodSummary`) |
| `biometric` | ZKTeco F09 ADMS/TA Push receiver (`BiometricDevice`, `BiometricSyncLog`, `BiometricRawPunch`, `BiometricUserMapping`) |
| `leaves` | CL/LOP calculation, holiday bridging, multi-stage approvals, cancellations, regularization |
| `overtime` | Planned & emergency OT requests, employee assignment, approvals |
| `advance` | Salary advance & loan applications, recovery configuration (`SINGLE_PAYMENT` / `MONTHLY_INSTALLMENT`), installments |
| `payroll` | Salary structures, monthly payroll runs, payslips, `PayrollRecoveryAllocation`, payments, executive adjustments |
| `production` | Work centres, machines, production tasks, operational issues (`production:read`, `production:manage`) |
| `workflow`, `notifications` | Generic workflow engine, in-app & web-push outbox notifications |

---

## 2. Frontend Portals & Layouts (`VERIFIED IN CURRENT SOURCE` — `hrm-frontend/src/`)

- **AppLayout** (`/dashboard`, `/employees`, `/departments`, `/designations`, `/attendance`, `/shifts`, `/leave`, `/payroll`, `/advances`, etc.): HR, CEO, CIO, Admin/Management routes.
- **EmployeeLayout** (`/employee/*`): `EMPLOYEE`-only portal (Dashboard, Profile, Attendance, Leave, Shifts, Overtime, Advance, My Payslips `/employee/payroll`, Requests, Documents, Settings).
- **ManagerLayout** (`/manager/*`): Department Manager routes.
- **ProductionOpsLayout** (`/supervisor/*`): Shared by `PPC` and `SUPERVISOR` (Dashboard, Team, Attendance, Shifts, Allocation, Production [PPC only], Machines, Issues, Leave, Overtime, Advance, Settings).
- **Route Guards**: `RoleRoute` checks `allowedCategories` against `user.category`.

---

## 3. Database & Migrations (`VERIFIED IN CURRENT SOURCE` — `hrm-backend/prisma/migrations/`)

- **27 migration directories** exist in `hrm-backend/prisma/migrations/`.
- **26 migrations** reported applied to `hrm_leave_e2e_test` (`REPORTED IN ANTIGRAVITY HISTORY`).
- **1 pending migration**: `20261224183000_add_payroll_recovery_allocation` (unapplied to `hrm_leave_e2e_test`).
