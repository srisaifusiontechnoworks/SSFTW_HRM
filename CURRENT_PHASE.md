# Current Phase

- **Active Phase**: Phase 2 – HRM Core Operations (`2.7 Leave Management – UAT & Stabilization`)
- **Latest Security & Route Stabilization (Task M5.4 – 18-12-2026)**:
  - Fixed `SupervisorLayout.tsx` category check from `'SUPERVISOR'` to `'PRODUCTION_MANAGER'` so Production Managers can access `/supervisor/*`.
  - Added parent-level `<RoleRoute allowedCategories={['HR', 'CEO']}>` in `App.tsx` around `/employees`, `/employees/new`, `/employees/:id`, `/departments`, `/designations`, and `/attendance`.
  - Confirmed `/leave` (`LeaveRoleDispatcher`) remains accessible to `EMPLOYEE`, `PRODUCTION_MANAGER`, `HR`, and `CEO`, and `/employee/leave` remains `EMPLOYEE`-only.
  - Files changed: `hrm-frontend/src/components/layout/SupervisorLayout.tsx`, `hrm-frontend/src/App.tsx`, `CURRENT_PHASE.md` (frontend build & lint verified).
- **Current UAT State**:
  - `4D.6`: **Blocked** – UAT account provisioning (`PrismaClientValidationError: Unknown field hrSubrole for select statement on model User` in `hrm-backend/scripts/provision-uat.ts`).
  - `4D.6.1`: **Investigation completed** (read-only schema & RBAC investigation confirmed `User` has `category: 'HR'` and no `hrSubrole` column).
  - `4D.6.2`: **Safe fix not yet implemented or approved** (remove `hrSubrole` from `hrm-backend/scripts/provision-uat.ts` and `hrm-backend/scripts/provision-uat.spec.ts`).
- **Next Gate**: Approve and apply `4D.6.2`, re-run `4D.6` (`npm run uat:provision` against `hrm_leave_e2e_test`), then execute `4D.1` live browser smoke test.

## Completed Subtask: Task 2.14.5 – CEO-Only Leave Cancellation Workflow
- **Status**: **Completed** (Leave Management module as a whole remains in stabilization).
- **Completed Scope**:
  - Cancellation requests go directly to CEO (`LEAVE_CANCELLATION_REQUESTED` outbox notification).
  - Only CEO can list, approve, or reject cancellation requests (`listCancellations`, `reviewCancellation` enforce `user.category === 'CEO'`; HR receives `403 Forbidden`).
  - HR cancellation approval UI removed from `HrLeavePage.tsx` (HR retains own leave cancellation submission/history).
  - Employee receives transactional `LEAVE_CANCELLATION_APPROVED` / `LEAVE_CANCELLATION_REJECTED` outbox notifications with idempotency keys.
  - Existing CL restoration, ledger reversal, audit logging, and status transitions preserved.
  - E2E split-CL/LOP fixture uses a dynamically calculated future UTC date.
- **Verification Evidence**:
  - Backend TypeScript (`npx tsc --noEmit`): **Passed**
  - Backend Unit Tests (`npm test`): **105/105 passed**
  - Leave API E2E (`npm run test:e2e -- test/leaves.e2e-spec.ts` on `hrm_leave_e2e_test`): **27/27 passed**
  - Manual UAT: Employee cancellation submission, CEO pending cancellation visibility, HR cancellation access restriction, CEO approval + employee notification, and CEO rejection + employee notification all **passed**.

## Completed Subtask: Task 2.14.6.2 – CEO-Only CL Balance Adjustment
- **Status**: **CLOSED** (Leave Management module as a whole remains in stabilization).
- **Completed Scope**:
  - `LeavesService.adjustBalance()` (`POST /leaves/balances/adjustments`) permits only `user.category === 'CEO'` to adjust another employee's CL balance; HR, Production Manager, and Employee are rejected with HTTP 403.
  - CEO self-adjustment is blocked (`ForbiddenException` 403).
- **Verification Evidence**:
  - TypeScript check (`npx tsc --noEmit`): **0 errors**
  - Automated unit tests (`npm test`): **106/106 passed**
  - API E2E tests (`npm run test:e2e -- test/leaves.e2e-spec.ts` on `hrm_leave_e2e_test`): **27/27 passed**
  - Manual UAT:
    - HR adjustment rejection (HTTP 403): **passed**
    - CEO adjustment of `UAT001`: **passed**
    - CEO self-adjustment: **not manually testable** because CEO users have no linked `Employee` record in `hrm_leave_e2e_test` (covered by unit test).
- **Improvement**: Add CEO self-adjustment API E2E coverage when a suitable CEO-linked `Employee` fixture becomes available.

## Completed Subtask: Task 2.14.7.5 – Enforce HR/CEO-Only Unauthorized Absence Access
- **Status**: **CLOSED** (Leave Management module as a whole remains in stabilization).
- **Root Cause**: `listUnauthorizedAbsences()` previously relied on `@Permissions('leave:read')` without enforcing the HR/CEO category restriction.
- **Completed Scope**:
  - `LeavesController.listUnauthorizedAbsences()` passes `@CurrentUser() user` to `LeaveRegularizationService.listUnauthorizedAbsences()`.
  - `LeaveRegularizationService.listUnauthorizedAbsences()` permits only `HR` and `CEO`; `EMPLOYEE`, `PRODUCTION_MANAGER`, and any other category receive HTTP 403.
  - Automated API E2E coverage verifies Employee → 403, Production Manager → 403, HR → 200, CEO → 200, with Task 2.14.7.4 read-endpoint security tests intact.
- **Verification Evidence**:
  - TypeScript (`npx tsc --noEmit`): **0 errors**
  - Backend unit tests (`npm test`): **106/106 passed**
  - Leave API E2E (`npm run test:e2e -- test/leaves.e2e-spec.ts` on `hrm_leave_e2e_test`): **28/28 passed**
  - Final diff audit: **0 blockers, 0 required corrections, 0 improvements**

## Leave Management UAT & Stabilization: CLOSED
- **Status**: **CLOSED** (Overall ERP project and future modules remain open).
- **Role-Based Manual UAT**:
  - **Employee**: 10 scenarios reviewed — 9 manually confirmed (Dashboard, full-day CL, half-day CL, pending CL reservation, cancellation request, pending cancellation state & balance, in-app cancellation outcome notification, leave history, permission boundaries); employee data isolation additionally verified through backend/automated tests.
  - **Supervisor**: 7/7 passed.
  - **HR**: 6/6 passed.
  - **CEO**: 10/10 passed.
- **Technical Verification (`hrm_leave_e2e_test`)**:
  - Backend TypeScript (`npx tsc --noEmit`): **Passed** (0 errors)
  - Backend unit tests (`npm test`): **106/106 passed**
  - Leave API E2E (`npm run test:e2e -- test/leaves.e2e-spec.ts`): **28/28 passed**
  - Frontend build (`npm run build`): **Passed** (0 errors)
  - Frontend lint (`npm run lint`): **0 errors, 20 pre-existing warnings**
- **Completed Security & Workflow Work**:
  - CEO-only cancellation approval/rejection, CEO-only CL balance adjustment, HR/CEO-only unauthorized absence access, Employee & Supervisor data isolation, approval & override workflows, cancellation balance restoration & notifications, and leave ledger, reservations, CL, and LOP calculations.
- **Open Separate Task – Browser Web Push Notification Configuration**:
  - In-app notifications work; browser push is currently unconfigured (`VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` are not configured in dev/UAT; `WebPushNotificationProvider` safely disables push when absent). Kept **OPEN**.
- **Known Non-Blocking Improvements**:
  - Frontend component testing infrastructure (Vitest/RTL) is not installed.
  - CEO self-adjustment manual UAT remains unavailable because CEO test accounts lack linked `Employee` records (automated unit coverage exists).
  - Legacy `LeavesPage.tsx` remains retained for rollback.

## Completed Subtask: Task 2.9.2 – Leave API Documentation
- **Status**: **CLOSED** (Leave Management stabilization remains **CLOSED**; Browser Web Push Notification Configuration remains **OPEN**).
- **Completed Scope**:
  - Updated Swagger documentation for all 26 Leave endpoints in `leaves.controller.ts` (including CEO-only and HR/CEO-only authorization descriptions and `@ApiResponse` decorators).
  - Added `@ApiProperty` / `@ApiPropertyOptional` metadata to all 11 Leave DTOs under `hrm-backend/src/leaves/dto/`.
  - Created `hrm-backend/docs/LEAVE_API.md`.
  - Updated `hrm-backend/docs/postman/leave-management.postman_collection.json` with CEO cancellation review, early decision, CEO override, and monthly summary requests.
- **Verification Evidence**:
  - TypeScript (`npx tsc --noEmit`): **Passed** (0 errors)
  - Backend unit tests (`npm test`): **14/14 files, 106/106 tests passed**
  - Postman collection JSON validation: **Passed**
  - Final read-only audit (Task 2.9.2.2): **PASS**
  - No database modifications, staging, commits, or pushes.
