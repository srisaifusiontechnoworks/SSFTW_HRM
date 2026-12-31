# Overtime Management API Reference (`/overtime`)

All endpoints require `Authorization: Bearer <JWT>` (`JwtAuthGuard`).

## 1. Supervisor & PPC Scoped Lookups
- **`GET /overtime/ppc/supervisors`** (`PPC` only)
  - Returns active `SUPERVISOR` users scoped to the PPC user's department: `[{ userId, employeeId, employeeCode, fullName, departmentId, departmentName }]`.
- **`GET /overtime/supervisor/department`** (`SUPERVISOR` only)
  - Derives `{ departmentId, departmentName }` from the authenticated Supervisor's `Employee` record.
- **`GET /overtime/supervisor/employees`** (`SUPERVISOR` only)
  - Returns active employees assigned to the authenticated Supervisor with their latest OT eligibility: `[{ id, employeeCode, fullName, eligible }]`.
- **`GET /overtime/requests/:id/eligible-employees`** (`PPC` or authorized `MANAGER`)
  - Returns active, OT-eligible employees under the request's `supervisorUserId`: `[{ id, employeeCode, firstName, lastName, eligible }]`.

## 2. Requests & Workflow
- **`GET /overtime/requests`** (All authenticated categories)
  - `EMPLOYEE`: only requests where the employee is assigned.
  - `MANAGER`: requests in `UserDepartmentScope` or assigned to the Manager's active `DEPARTMENT_MANAGER` workflow step.
  - `CEO`, `CIO`, `HR`, `PPC`, `SUPERVISOR`: all OT requests, enriched with `currentWorkflowStage` and `assignments[].employee` (`{ id, firstName, lastName, employeeCode }`).
- **`GET /overtime/requests/:id/workflow`** (Authorized roles; `EMPLOYEE` assigned-only, `MANAGER` department-scoped)
  - Returns `{ workflow, assignmentHistory }` for the request's `WorkflowInstance`.
- **`POST /overtime/planned`** (`PPC` only)
  - Body: `{ jobName, workDescription, jobCode?, departmentId, reason, requiredEmployees, otDate, startTime, endTime, supervisorUserId }`.
  - Creates `OvertimeRequest` (`PLANNED`) and starts `WorkflowInstance` at `SUPERVISOR`.
- **`PATCH /overtime/requests/:id/assign`** (`SUPERVISOR` only; must match `supervisorUserId`)
  - Body: `{ employeeIds: string[], reason?: string }`.
  - Validates unique IDs, `employeeIds.length >= requiredEmployees`, OT eligibility, and active `EmployeeSupervisorAssignment`. Advances `SUPERVISOR` → `PPC`.
- **`POST /overtime/emergency`** (`SUPERVISOR` only)
  - Body: `{ jobName, workDescription, jobCode?, departmentId, reason, otDate, startTime, endTime, actualWorkStart?, employeeIds }`.
  - Creates `OvertimeRequest` (`EMERGENCY`) and starts `WorkflowInstance` at `PPC`.
- **`PATCH /overtime/requests/:id/assignments`** (`PPC` or authorized `MANAGER` at `PENDING_APPROVAL`)
  - Body: `{ employeeIds: string[], reason: string }`.
  - Updates `OvertimeAssignment` rows and records `ASSIGNMENTS_EDITED` in `OvertimeAssignmentHistory` without advancing the workflow.
- **`PATCH /overtime/requests/:id/review`** (`PPC`, `MANAGER`, `HR`, `CEO`, `CIO`)
  - Body: `{ decision: 'APPROVED' | 'REJECTED' | 'RETURNED', remarks?: string, employeeIds?: string[] }`.
  - `REJECTED` and `RETURNED` require non-empty `remarks`. `RETURNED` is restricted to `PPC` and `MANAGER` on `PLANNED` OT and resets `WorkflowInstance` to `SUPERVISOR`.
- **`POST /overtime/requests/:id/verify-attendance`** (`HR`, `CEO`, `CIO`)
  - Verifies `Attendance` check-in/out against the OT interval and sets `PAYROLL_READY` or `ATTENDANCE_MISMATCH`.
- **`PATCH /overtime/requests/:id/cancel`** (Authorized requester / `HR` / `CEO` / `CIO`)
  - Body: `{ reason: string }`. Sets `CANCELLED`.

## 3. Eligibility & Rates
- **`GET /overtime/employees/:employeeId/eligibility`** → `{ employeeId, eligible, lastChangedAt, reason }`.
- **`PATCH /overtime/employees/:employeeId/eligibility`** (`HR`, `CEO`, `CIO`) → Body: `{ eligible: boolean, reason: string }`.
- **`GET /overtime/rates`** → Lists `OvertimeRateConfig` records.
- **`POST /overtime/rates`** (`HR` only) → Body: `{ rateMultiplier, effectiveFrom, reason }`.
- **`PATCH /overtime/rates/:id/review`** (`CEO`, `CIO` only) → Body: `{ decision: 'APPROVED' | 'REJECTED', remarks?: string }`.
