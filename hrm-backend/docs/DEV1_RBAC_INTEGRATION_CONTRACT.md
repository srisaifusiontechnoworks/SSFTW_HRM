# Dev1 RBAC & Permission Integration Contract

## 1. Permanent User Categories
Use only these seven `UserCategory` values:
`CEO`, `CIO`, `HR`, `MANAGER`, `PPC`, `SUPERVISOR`, `EMPLOYEE`.

Do **not** reintroduce `PRODUCTION_MANAGER`.

## 2. Canonical Permission Catalogue
Import all permission definitions from `hrm-backend/src/auth/permissions.constants.ts` (`PERMISSION_CATALOGUE`, `ACTIVE_PERMISSIONS`, `CATEGORY_DEFAULT_ACTIVE_PERMISSIONS`).

- **ACTIVE (13):** `self_leave:create`, `self_leave:read`, `self_attendance:read`, `leave:read`, `leave:approve`, `attendance:read`, `attendance:manage`, `employee:read`, `employee:manage`, `department:read`, `department:manage`, `designation:read`, `designation:manage`.
- **INTEGRATION_CONTRACT (18):** Self-service (`self_attendance:punch`, `self_profile:read`, `self_payslip:read`), Identity (`employee_identity:*`), Documents (`employee_document:*`), Org admin (`users:manage`, `roles:manage`, `system_settings:manage`), Production (`production:*`), Payroll (`payroll:*`).
- **NEEDS_DESIGN (3):** `company_reports:read`, `accounts:read`, `accounts:manage`.

## 3. Enforcement Rules
- Every protected controller must use `@UseGuards(JwtAuthGuard, PermissionsGuard)` and `@Permissions(...)`.
- `MANAGER` queries must filter by `UserDepartmentScope` inside backend services (`EmployeesService`, `AttendanceService`, etc.).
- Approval stages must go through `WorkflowModule` (`Employee → Supervisor → PPC (Production only) → Department Manager → HR → CEO/CIO`) and never rely on designation names alone.
- Sensitive identity/document access must enforce explicit permissions and audit logging.
