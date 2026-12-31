# SSFTW_HRM — Central Security Remediation Contract v1.3

> **Status:** `PROPOSED_PENDING_APPROVAL` — Design and documentation contract only. **Not approved for implementation.**  
> **Baseline:** Branch `feature/payroll` | HEAD `3cf1eaa`

---

## 1. Purpose, Scope, and Version History
This contract consolidates the read-only security audit findings, corrected endpoint-to-permission mappings, unresolved business decisions, and safe remediation sequence for **SSFTW_HRM**.

- **v1.0:** Initial Central Security Permission Matrix.
- **v1.1:** Corrective design review (`SELF_ONLY` self-service, separated sensitive permissions, explicit `UserPermission` transition policy, decision register).
- **v1.2:** Evidence completion audit (catalogue-only vs enforced status, Shift Management `NOT_VERIFIED`, Biometric replay vs duplicate distinction).
- **v1.3 (this document):** Corrected Overtime/Advance/Payroll endpoint contracts (separating `overtime:lookup` from mutations), employee provisioning contract, and 10-step safe remediation sequence.

---

## 2. Verified Current Security Architecture (`VERIFIED_IMPLEMENTED`)
- **Central Evaluator (`PermissionEvaluationService.hasAllPermissions()`, `hrm-backend/src/auth/services/permission-evaluation.service.ts:20-90`):**
  1. Explicit `UserPermission.granted = false` → **DENY** (overrides all inherited role grants).
  2. Explicit `UserPermission.granted = true` → **GRANT**.
  3. Inherited `UserRole → RolePermission` → **GRANT** (multiple roles combined).
  4. Otherwise → **DENY** (default-deny).
- **Database Constraint (`schema.prisma:308`):** `UserPermission` uses `@@id([userId, permissionId])`, preventing duplicate/conflicting rows for the same user-permission pair.
- **Live Evaluation:** `PermissionsGuard` evaluates permissions live on every request (no stale JWT permission claims).

---

## 3. Permission Enforcement Status

### Enforced by `PermissionsGuard` (`VERIFIED_IMPLEMENTED`)
- `employee:read`, `employee:manage`
- `department:read`, `department:manage`
- `designation:read`, `designation:manage`
- `leave:read`, `leave:approve`
- `self_leave:create`, `self_leave:read`
- `attendance:read`, `attendance:manage`
- `self_attendance:read`
- `workflow:read_assigned`, `workflow:act_assigned`

### Catalogue-Only / Integration-Contract-Only (`VERIFIED_NOT_IMPLEMENTED` in `PermissionsGuard`)
- `self_profile:read`, `self_payslip:read`, `self_attendance:punch`
- `employee_identity:*`, `employee_document:*`
- `users:manage`, `roles:manage`, `system_settings:manage`
- `production:read`, `production:manage`
- `payroll:read`, `payroll:process`
- `company_reports:read`, `accounts:read`, `accounts:manage`

### Proposed Permissions (`PROPOSED_PENDING_APPROVAL`)
All Overtime, Advance, Biometric, and additional Payroll permissions listed in Sections 4–6.

---

## 4. Corrected Overtime Endpoint Matrix (`PROPOSED_PENDING_APPROVAL`)
Currently protected by `JwtAuthGuard` only (`overtime.controller.ts:18`).

| Endpoint / Operation | Proposed Permission | Type | Scope / Workflow / Business Restriction |
|---|---|---|---|
| `GET /overtime/ppc/supervisors` | `overtime:lookup` | Read | `PPC` + active supervisors in PPC dept |
| `GET /overtime/supervisor/department` | `overtime:lookup` | Read | `SUPERVISOR` + assigned dept |
| `GET /overtime/supervisor/employees` | `overtime:lookup` | Read | `SUPERVISOR` + assigned employees |
| `GET /overtime/requests/:id/eligible-employees` | `overtime:lookup` | Read | `PPC` / `MANAGER` / `SUPERVISOR` + request scope |
| `GET /overtime/requests/:id/workflow` | `overtime:read` | Read | Self / Dept / Workflow scope |
| `GET /overtime/requests` | `overtime:read` | Read | `MANAGER` `UserDepartmentScope`; `EMPLOYEE` `SELF_ONLY` |
| `POST /overtime/planned` | `overtime:create_planned` | Mutate | `PPC` + canonical `supervisorUserId` |
| `PATCH /overtime/requests/:id/assign` | `overtime:assign_employees` | Mutate | `SUPERVISOR` + active `SUPERVISOR` step |
| `POST /overtime/emergency` | `overtime:create_emergency` | Mutate | `SUPERVISOR` + assigned employees |
| `PATCH /overtime/requests/:id/assignments` | `overtime:assign_employees` | Mutate | `PPC` / `MANAGER` at active stage + dept scope |
| `PATCH /overtime/requests/:id/review` | `overtime:approve` | Mutate | Active workflow stage + assignee/pool + no self-approval |
| `POST /overtime/requests/:id/verify-attendance` | `overtime:verify_attendance` | Mutate | `HR` + approved OT |
| `PATCH /overtime/requests/:id/cancel` | `overtime:cancel` | Mutate | Requester / authorized reviewer + non-terminal |
| `GET /overtime/employees/:employeeId/eligibility` | `overtime:eligibility_read` | Read | `HR` / `CEO` / `CIO` |
| `PATCH /overtime/employees/:employeeId/eligibility` | `overtime:eligibility_manage` | Mutate | `HR` / `CEO` / `CIO` |
| `GET /overtime/rates` | `overtime:rate_read` | Read | `HR` / `CEO` / `CIO` |
| `POST /overtime/rates` | `overtime:rate_manage` | Mutate | `HR` (proposes rate) |
| `PATCH /overtime/rates/:id/review` | `overtime:rate_approve` | Mutate | `CEO` / `CIO` (`isTopExecutive`) |

---

## 5. Corrected Advance Endpoint Matrix (`PROPOSED_PENDING_APPROVAL`)
Currently protected by `JwtAuthGuard` only (`advance.controller.ts:18`). Salary basis is net salary after deductions from the trusted backend calculation.

| Endpoint / Operation | Proposed Permission | Type | Scope / Workflow / Business Restriction |
|---|---|---|---|
| `GET /advance/salary-components` | `advance:salary_component_read` | Read | `HR` (trusted provider catalogue) |
| `GET /advance/policies` | `advance:read` | Read | `HR` / `CEO` / `CIO` |
| `POST /advance/policies` | `advance:policy_manage` | Mutate | `HR` (enters Exec workflow) |
| `PATCH /advance/policies/:id/review` | `advance:approve_executive` | Mutate | `CEO` / `CIO` (`isTopExecutive`) |
| `GET /advance/requests` | `advance:self_read` / `advance:read` | Read | `SELF_ONLY` for employees; `HR`/`Exec` scoped |
| `POST /advance/requests` | `advance:self_apply` | Mutate | `SELF_ONLY` + concurrent limit |
| `PATCH /advance/requests/:id/review` | `advance:review_hr` / `advance:approve_executive` | Mutate | Active workflow stage + no self-review |
| `POST /advance/requests/:id/disburse` | `advance:disburse` | Mutate | Approved request + idempotency |
| `POST /advance/requests/:id/repayments` | `advance:repayment_manage` | Mutate | Disbursed/repaying + idempotency |
| `GET /advance/requests/:id/financial-context` | `advance:financial_read` | Read | `HR` / `CEO` / `CIO` (Exec-only fields guarded) |
| `GET /advance/executive-summary` | `advance:executive_read` | Read | `CEO` / `CIO` (`isTopExecutive`) |
| `POST /advance/repayments/:repaymentId/reverse` | `advance:repayment_reverse` | Mutate | Immutable allocation ledger |

---

## 6. Corrected Payroll Endpoint Matrix (`PROPOSED_PENDING_APPROVAL`)
Currently protected by `JwtAuthGuard` only (`payroll.controller.ts:18`).

| Endpoint / Operation | Proposed Permission | Type | Scope / Workflow / Business Restriction |
|---|---|---|---|
| `POST /payroll/salary-structures` | `payroll:structure_manage` | Mutate | `HR` (`PENDING_BUSINESS_DECISION` for Exec) |
| `GET /payroll/runs` | `payroll:read` | Read | `HR` / `CEO` / `CIO` |
| `POST /payroll/runs` | `payroll:process` | Mutate | `HR` |
| `PATCH /payroll/runs/:id/review` | `payroll:approve_executive` | Mutate | `CEO` / `CIO` (`isTopExecutive`), no self-approval |
| `POST /payroll/payslips/:payslipId/payments` | `payroll:pay` | Mutate | Approved/finalized run + idempotency |
| `GET /payroll/my-payslips` | `self_payslip:read` | Read | `SELF_ONLY` (`self_payslip:read` is catalogue-only) |

---

## 7. Employee Provisioning & Category-Transition Contract (`VERIFIED_NOT_IMPLEMENTED`)
- **New Employee (`EmployeesService.create()`):** Must atomically create `User` + `Employee`, resolve the configured default `Role` for `User.category`, assign `UserRole`, provision `UserDepartmentScope` separately where applicable, and audit-log — rolling back the entire transaction on failure.
- **Category Transitions:** Reconcile only the designated default role, preserve legitimate additional roles, re-evaluate department scopes, **preserve explicit denials (`granted = false`)**, and require auditable review of old explicit grants (`granted = true`).

---

## 8. Scope and Workflow Invariants
- A permission grant never bypasses data or workflow restrictions.
- `MANAGER`: `UserDepartmentScope` enforced in list, detail, search, export, and reporting paths; empty scope denies.
- `PPC` / `SUPERVISOR`: Assigned production/employee boundaries enforced.
- `EMPLOYEE`: `SELF_ONLY` ownership enforced.
- Frontend `hasPermission()` controls UX only; backend guards and service-level scope checks are authoritative.

---

## 9. Biometric Security & Shift Management Boundary
- **Biometric (`/iclock/*`):** Separate from user JWT; fail-closed `BIOMETRIC_ALLOWED_SERIALS` allowlist; `1mb` payload limit; SHA-256 `rawLine` idempotency prevents duplicate insertion (not cryptographic anti-spoofing/replay protection; mitigated by Windows Firewall restriction). Rate limiting and mapping admin endpoints are not yet implemented.
- **Shift Management:** `NOT_VERIFIED` on `feature/payroll` (resides on Dev1's unmerged branch).

---

## 10. Pending Business Decision Register (`PENDING_BUSINESS_DECISION`)
1. CEO/CIO vs HR authority for `attendance:manage`.
2. Advance disbursement authority and segregation of duties.
3. Advance repayment administration and reversal authority.
4. Payroll payment execution (`payroll:pay`) authority.
5. Payroll adjustment (`payroll:adjust`) authority.
6. Biometric device management and employee-device mapping authority.
7. Operational access vs oversight-only access for CEO/CIO per sensitive module.
8. Exact default `Role` names for `CEO`, `CIO`, `MANAGER`, `PPC`, `SUPERVISOR`, `HR`, `EMPLOYEE`.
9. Explicit `UserPermission.granted = true` transition policy on category changes.
10. Additional-role assignment, retention, and revocation policy.

---

## 11. Ordered Remediation Sequence (Not Executed)
1. Approve permission catalogue, endpoint mappings, and 7 category-to-default-role mappings.
2. Inspect actual `Role`, `UserRole`, `RolePermission`, `UserPermission`, and `UserDepartmentScope` records in `hrm_leave_e2e_test`.
3. Generate a read-only, idempotent backfill preview and review explicit overrides.
4. Approve and execute least-privilege `UserRole` backfill.
5. Implement transactional `UserRole` provisioning in `EmployeesService.create()`.
6. Add `PermissionsGuard` + `@Permissions(...)` to `OvertimeController`, `AdvanceController`, and `PayrollController`.
7. Add positive, negative, and explicit-deny (`granted = false`) tests for every newly guarded module.
8. Perform post-migration permission audit.

---

## 12. Out of Scope
- Modifying Dev1's unmerged Attendance/Shift branch.
- Applying Payroll migrations or altering database state.
- Implementing any code changes prior to explicit approval.
