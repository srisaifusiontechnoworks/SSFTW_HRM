# SSFTW_HRM — Master Project Context

> **Purpose**: Primary ChatGPT Project memory document for **SSFTW_HRM — ERP Development & Production Readiness**.
> **Repository Branch & HEAD**: `feature/payroll` at `c9478a7` (`merge: integrate Attendance and Shift management from Dev1`) — `VERIFIED IN GIT HISTORY`.
> **Audit Date**: 2026-12-25.

---

## 1. Document Map (Authoritative Sources)

| Document | Authoritative For |
| --- | --- |
| [SSFTW_HRM_MASTER_CONTEXT.md](./SSFTW_HRM_MASTER_CONTEXT.md) | High-level project overview, six ERP phases, stack, and navigation |
| [SSFTW_HRM_DEVELOPMENT_HISTORY.md](./SSFTW_HRM_DEVELOPMENT_HISTORY.md) | Chronological development history, commits, merges, and Antigravity sessions |
| [SSFTW_HRM_BUSINESS_RULES.md](./SSFTW_HRM_BUSINESS_RULES.md) | Consolidated approved business rules, formulas, and unresolved conflicts |
| [SSFTW_HRM_ARCHITECTURE_REFERENCE.md](./SSFTW_HRM_ARCHITECTURE_REFERENCE.md) | Backend modules, frontend portals, database/migrations, and RBAC matrix |
| [SSFTW_HRM_MODULE_STATUS.md](./SSFTW_HRM_MODULE_STATUS.md) | Module-by-module implementation, test, integration, and UAT status |
| [SSFTW_HRM_OPEN_ISSUES.md](./SSFTW_HRM_OPEN_ISSUES.md) | Known P0/P1/P2 defects, blockers, and next actions |
| [SSFTW_HRM_PRODUCTION_READINESS.md](./SSFTW_HRM_PRODUCTION_READINESS.md) | Deployment gate, migration safety, security, backup/restore, and UAT checklist |
| [SSFTW_HRM_DECISION_REGISTER.md](./SSFTW_HRM_DECISION_REGISTER.md) | Approved architectural/business decisions and superseded choices |

---

## 2. Project Overview & Objectives

- **Project**: SSFTW_HRM (Enterprise Resource Planning — HRM-first rollout). `VERIFIED IN CURRENT SOURCE` (`docs/PROJECT_PLAN.md`, `DECISIONS.md`).
- **Priority**: HRM Core Operations (Phase 2) is prioritized before Payroll (Phase 3), CRM & Sales (Phase 4), Inventory/Purchase/Production (Phase 5), and Company Management/Reports (Phase 6). `USER-APPROVED DECISION` (`DECISIONS.md`).
- **Target UAT Database**: `hrm_leave_e2e_test` (PostgreSQL). All E2E/UAT provisioning must target `hrm_leave_e2e_test` exclusively. `USER-APPROVED DECISION` (`DECISIONS.md`).

---

## 3. Technology Stack (`VERIFIED IN CURRENT SOURCE`)

- **Backend** (`hrm-backend/package.json`):
  - NestJS `^12.0.1` (`@nestjs/core`, `@nestjs/common`, `@nestjs/platform-express`, `@nestjs/jwt`, `@nestjs/schedule`, `@nestjs/swagger`)
  - Prisma `^7.10.1` with `@prisma/adapter-pg` and `pg ^8.23.1` (ESM `"type": "module"`)
  - Vitest `^4.1.x` (`npm test`, `npm run test:e2e`), `oxlint ^1.58.0`
  - `web-push ^4.0.0` (browser push provider; safely disabled when VAPID keys are absent)
- **Frontend** (`hrm-frontend/package.json`):
  - React `^19.3.1`, TypeScript `~7.0.2`, Vite `^8.4.0`, Tailwind CSS `^4.3.5`
  - `react-router-dom ^7.18.7`, `axios ^1.22.0`, `lucide-react ^1.90.0`
  - `jspdf ^4.2.1`, `jspdf-autotable ^5.0.9`, `xlsx ^0.18.5`
  - `oxlint ^1.94.0`

---

## 4. Six ERP Phases (`VERIFIED IN CURRENT SOURCE` — `docs/PROJECT_PLAN.md`)

1. **Foundation, Authentication & Access Control** (1.1–1.4: `Implemented`)
2. **HRM Core Operations** (2.1–2.9: Employees, Departments/Designations, Attendance, Leave Management UAT `CLOSED`, Web Push `Open`, Leave API Docs `CLOSED`)
3. **Payroll & Employee Benefits** (3.1–3.6: Planned in `PROJECT_PLAN.md`; actively implemented on `feature/payroll` with Overtime, Advance, Biometric ADMS, and Payroll)
4. **CRM & Sales Management** (4.1–4.5: Planned)
5. **Inventory, Purchase & Production Operations** (5.1–5.6: Planned; `production` backend module & supervisor pages exist on `feature/payroll`)
6. **Company Management, Reports & Integration** (6.1–6.5: Planned)

---

## 5. Seven User Categories & RBAC

The system uses **7 `UserCategory` values** (`CEO`, `CIO`, `HR`, `MANAGER`, `PPC`, `SUPERVISOR`, `EMPLOYEE`) with centralized `PermissionsGuard` + `Role` / `Permission` / `RolePermission` / `UserRole` / `UserPermission` (explicit deny precedence) / `UserDepartmentScope`. `VERIFIED IN CURRENT SOURCE` & `REPORTED IN ANTIGRAVITY HISTORY`.

---

## 6. Current State Summary (as of 2026-12-25)

- **Leave Management**: Stabilization & API Docs `CLOSED`; manual UAT passed across Employee, Supervisor, HR, CEO (`CURRENT_PHASE.md`).
- **Attendance & Shift (Dev1)**: Merged into `feature/payroll` at `c9478a7` (`VERIFIED IN GIT HISTORY`).
- **Overtime, Advance, Payroll, Biometric ADMS (Dev2)**: Implemented on `feature/payroll`; `AttendanceLedgerService.getMonthlyLedger()` `totalDays` Prisma validation error fixed and unit-tested (`TEST VERIFIED`: 13/13 tests in `attendance-ledger.service.spec.ts` + `payroll.service.spec.ts`).
- **Open Live UAT Issues**:
  1. `EMPLOYEE` Payroll page insufficient permission investigation.
  2. `SUPERVISOR` all-tabs insufficient permission investigation (e.g. missing `production:read`, `SupervisorDashboardPage` / `SupervisorTeamPage` API calls).
  3. Pending migration `20261224183000_add_payroll_recovery_allocation` not yet applied to `hrm_leave_e2e_test`.
