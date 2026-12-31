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

## 5. Payroll Payment Authority (`DEC-005`)
- **Decision ID**: `DEC-005`
- **Status**: `APPROVED` (29 December 2026)
- **Rule**: `payroll:pay` (`POST /payroll/payslips/:payslipId/payments`) is granted exclusively to **HR**, **CEO**, and **CIO** (and denied to `MANAGER`, `PPC`, `SUPERVISOR`, `EMPLOYEE`), subject to `APPROVED` payroll run status, idempotency, and explicit `UserPermission.granted = false` precedence.

## 4. Overtime (OT) Management Business Rules (DEC-004)
- **Decision ID**: `DEC-004`
- **Title**: Five-Stage Overtime Approval, Attendance Discrepancy & Re-verification, Rejection Override, Payroll Readiness, and CEO Global Visibility
- **Status**: `APPROVED`
- **Approval Date**: 26 December 2026
- **Affected Modules**: Overtime, Attendance, Payroll, RBAC, and relevant role-specific frontend workflows
- **Relationship to Previous Decisions**: Extends Phase 3 (`3.3 Overtime calculation and shift allowances`) under Section 1 (ERP Priority & Roadmap). Note: Legacy `PRODUCTION_MANAGER` references in Section 2 (Leave Management) remain preserved for Leave history and are flagged for separate reconciliation where applicable.

### A. Five-Stage OT Approval Chain
- Mandatory sequential approval chain: **SUPERVISOR → PPC → MANAGER → HR → CEO/CIO** (CEO and CIO hold equal, independent final decision authority).
- Every stage supports three decisions:
  - `FULL_OT`: Approve the complete assigned OT period.
  - `WORKED_OT`: Approve only the verified worked OT period.
  - `REJECT`: Reject with mandatory non-whitespace remarks.
- Higher-level approvers may revise earlier approved hours; all previous decisions and payable-minute values must remain preserved in history.

### B. Timing Discrepancy Detection
- All relevant assigned-versus-actual OT timing discrepancies (e.g., early checkout, late checkout, late arrival, break during assigned OT, or other attendance timing mismatches) must be flagged to the assigned **Supervisor** first.
- There is no fixed tolerance threshold.

### C. Missing Attendance Punches & Re-verification
- When check-in or checkout is missing:
  - The employee is ineligible for OT.
  - OT cannot enter normal approval or become `PAYROLL_READY`.
  - The employee must request attendance correction through the existing Attendance workflow.
  - After correction approval, the employee must explicitly select **Reverify Attendance** on the OT page.
  - Successful re-verification enters the normal approval chain starting with Supervisor; failed verification remains ineligible.
- Original verification, attendance correction, and re-verification history must be preserved.

### D. Rejection and Override Authority
- A rejection stops normal workflow progression.
- **Override Authority**:
  - `SUPERVISOR`: No
  - `PPC`: No
  - `MANAGER`: Yes
  - `HR`: Yes
  - `CEO`: Yes
  - `CIO`: Yes (equal final authority to CEO)
- Every override requires mandatory non-whitespace justification and must retain: original rejecting approver and category, original rejection reason, override actor and category, override timestamp, override justification, previous and new decisions, and previous and new payable minutes.
- Overrides must appear as distinct events in the approval history/timeline. Manager and HR overrides must continue through the remaining sequential approval stages. CEO retains final approval authority, and CEO override must not erase earlier decisions.

### E. PAYROLL_READY & Calculation
- Only eligible OT that completes all five approval stages and receives final **CEO** approval can become `PAYROLL_READY`.
- Only `PAYROLL_READY` OT may be consumed by Payroll.
- Payroll must use final approved payable OT hours/minutes, not scheduled request duration, preserving the approved formula: `(Per-day salary / 9) × 1.5 × approved OT hours`.

### G. Planned OT Past-Date Restriction & Temporary UAT Simulator
- **Planned OT Past-Date Rule (Permanent)**: Planned OT must not be created for a previous `Asia/Kolkata` business date (enforced in both `PPCOvertimePage.tsx` and `OvertimeService.createPlannedOt()`).
- **Temporary UAT EOD Simulator**: `POST /overtime/uat/simulate-eod` (`OvertimeLifecycleService.simulateEodForUat`) is a temporary CEO-only UAT testing utility restricted to `hrm_leave_e2e_test`, not a permanent business capability.
- CEO must have visibility into all OT records irrespective of department or workflow status (including pending, rejected, cancelled, historical, missing-punch, discrepancy, attendance correction/re-verification, approval history, and payroll consumption information).
- Global read visibility does not automatically grant unlimited editing, cancellation, or reopening powers.
