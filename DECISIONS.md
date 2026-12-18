# Architectural & Business Decisions

## 1. ERP Priority & Roadmap
- **HRM First**: HRM Core Operations (Phase 2) is the first major ERP priority before Payroll (Phase 3), CRM & Sales (Phase 4), Inventory/Purchase/Production (Phase 5), and Company Management/Reports (Phase 6).
- **Strict Six-Phase Hierarchy**: All work maps to Phases 1–6; sub-stages (e.g., `4D`–`4I`) are numbered tasks/subtasks within Phase 2.

## 2. Leave Management Business Rules
- **CL Entitlement**: 1 Casual Leave (CL) per month, maximum 12 per year, no carry-forward; mid-month joiners receive the monthly entitlement; half-day (`FIRST_HALF` / `SECOND_HALF`) supported.
- **All-or-Nothing CL Eligibility & Holiday Bridging**: Any holiday or weekly-off inside or immediately adjacent to an absence blocks CL for the entire request and converts connected holidays into LOP (with session-specific half-day attendance separation).
- **Mandatory Remarks**: Remarks/reason are mandatory and non-whitespace for all leave applications and rejections.
- **Approval Workflows**:
  - Employee → Supervisor → HR (`hrReview`) → CEO (`finalReview`).
  - Production Manager → HR Exception (`exceptionReview`) → CEO (`finalReview`).
  - HR → CEO (`finalReview`).
  - CEO Early Decision (`earlyDecision`) requires explicit warning confirmation and preserves pending earlier stages.
  - CEO Override (`ceoOverride`) is strictly limited to Case A (Employee rejected by assigned Supervisor with verified `supervisorReviewedById`) and Case B (Production Manager rejected by HR exception).
- **Self-Approval Prohibition**: No user (Employee, Supervisor, HR, CEO) can approve or reject their own leave request.
- **CEO-Only Cancellation Approval**: Employee leave cancellation requests route directly to CEO (`LEAVE_CANCELLATION_REQUESTED`). Only CEO can list, approve, or reject cancellations; HR has no cancellation approval/rejection role or notification. Employees receive `LEAVE_CANCELLATION_APPROVED` / `LEAVE_CANCELLATION_REJECTED` outcome notifications.
- **CEO-Only CL Balance Adjustment**: CL balance adjustments (`POST /leaves/balances/adjustments`) are CEO-only. CEO may adjust another employee's CL balance, CEO cannot adjust their own balance, and HR cannot adjust any employee's CL balance.
- **Unauthorized Absence Record Access**: Only HR and CEO may list and view unauthorized absence records (`GET /leaves/unauthorized-absences`). Production Manager and Employee cannot access this administrative record list. Backend service-level authorization is mandatory; frontend visibility or `leave:read` alone is insufficient.

## 3. UAT & Database Isolation
- **Isolated Database Only**: All E2E and UAT provisioning must target `hrm_leave_e2e_test` exclusively; `scripts/provision-uat.ts` must abort before Prisma initialization if `DATABASE_URL` does not exact-match `hrm_leave_e2e_test`.
- **No Hardcoded Passwords**: `UAT_DEFAULT_PASSWORD` must be supplied explicitly via environment variable and never hardcoded or logged.
