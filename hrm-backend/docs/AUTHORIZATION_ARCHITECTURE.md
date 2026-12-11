# HRM Authorization & Access Control Architecture

## 1. Core Principles

1. **Four Primary User Categories (`UserCategory`)**:
   - `CEO`
   - `HR`
   - `PRODUCTION_MANAGER`
   - `EMPLOYEE`
2. **HR Sub-Roles Are Configurable Roles, Not Categories**:
   - Accounts staff, attendance operators, and payroll staff are `HR` users (`User.category = HR`) assigned one or more configurable `Role` records (e.g., `HR_ACCOUNTS`, `HR_ATTENDANCE`, `HR_PAYROLL`, `HR_EMPLOYEE_ADMIN`).
   - A single `HR` user can hold multiple roles simultaneously.
   - No `HR` user is assumed to have access to payroll, accounts, or attendance by default—access is strictly derived from their assigned `RolePermission`s and `UserPermission` overrides.
3. **Separate `User` and `Employee` Models (1-to-1)**:
   - `User` holds authentication credentials (`username`, optional `email`, `passwordHash`, `mustChangePassword`), `category`, `status`, `Session` records, and RBAC assignments (`UserRole`, `UserPermission`).
   - `Employee` holds HR domain data (`employeeCode`, `designation`, `departmentId`, `baseSalary`, `hireDate`, etc.) and has a mandatory unique `userId` foreign key to `User`.
   - Every `EMPLOYEE` category account MUST receive a linked `Employee` record through the application onboarding workflow, with `username` defaulting to `employeeCode` and `mustChangePassword = true` for temporary-password onboarding.
   - `User.email` is optional (`String? @unique`) because factory employees may not have email addresses.
   - A `CEO` account may exist without an `Employee` record.
4. **Least Privilege & Resource Scoping**:
   - Permissions use a strict two-segment format: `resource:action` (matching `Permission.code` and `@@unique([resource, action])`).
   - `EMPLOYEE` users are restricted to self-service permissions (`self_*:*`) and data-scoped to `resource.employeeId === currentUser.employeeId`.
   - `PRODUCTION_MANAGER` users are restricted to production-related functionality and department-scoped employee/attendance views via `UserDepartmentScope`, with no access to payroll or system settings unless explicitly granted.

---

## 2. Permission Model (`resource:action`)

All permission codes follow the strict two-segment `<resource>:<action>` convention so `code === "${resource}:${action}"`:

| Domain | Permission Code | `resource` | `action` | Description |
| :--- | :--- | :--- | :--- | :--- |
| **System & RBAC** | `system_settings:manage` | `system_settings` | `manage` | Manage global system settings |
| | `users:manage` | `users` | `manage` | Create/update/deactivate users & credentials |
| | `roles:manage` | `roles` | `manage` | Create/edit roles & assign permissions |
| | `company_reports:read` | `company_reports` | `read` | Access company-wide executive reports |
| **Employee Admin** | `employee:read` | `employee` | `read` | View employee directory & profiles |
| | `employee:manage` | `employee` | `manage` | Create/update employee records |
| **Attendance** | `attendance:read` | `attendance` | `read` | View employee attendance records |
| | `attendance:manage` | `attendance` | `manage` | Record/edit/import attendance |
| **Leave** | `leave:read` | `leave` | `read` | View leave requests |
| | `leave:approve` | `leave` | `approve` | Approve or reject leave requests |
| **Payroll** | `payroll:read` | `payroll` | `read` | View payroll runs and payslips |
| | `payroll:process` | `payroll` | `process` | Create/calculate/approve payroll runs |
| **Accounts** | `accounts:read` | `accounts` | `read` | View accounts & financial HR entries |
| | `accounts:manage` | `accounts` | `manage` | Manage accounts-related HR operations |
| **Production** | `production:read` | `production` | `read` | View production operations |
| | `production:manage` | `production` | `manage` | Manage production-related workflows |
| **Self-Service** | `self_profile:read` | `self_profile` | `read` | View own employee profile |
| | `self_attendance:read` | `self_attendance` | `read` | View own attendance history |
| | `self_leave:create` | `self_leave` | `create` | Submit own leave requests |
| | `self_leave:read` | `self_leave` | `read` | View own leave requests |
| | `self_payslip:read` | `self_payslip` | `read` | View/download own payslips |

---

## 3. Default Role-to-Permission Mapping

| `UserCategory` | Default / Configurable Roles | Granted Permissions |
| :--- | :--- | :--- |
| `CEO` | `CEO` | All system, RBAC, company-wide reports, and authorized HRM permissions |
| `HR` | `HR_EMPLOYEE_ADMIN` *(assignable)* | `employee:read`, `employee:manage`, `leave:read`, `leave:approve` |
| `HR` | `HR_ATTENDANCE` *(assignable)* | `attendance:read`, `attendance:manage`, `employee:read` |
| `HR` | `HR_PAYROLL` *(assignable)* | `payroll:read`, `payroll:process`, `employee:read` |
| `HR` | `HR_ACCOUNTS` *(assignable)* | `accounts:read`, `accounts:manage`, `payroll:read` |
| `PRODUCTION_MANAGER` | `PRODUCTION_MANAGER` | `production:read`, `production:manage`, `employee:read` *(department-scoped)*, `attendance:read` *(department-scoped)* |
| `EMPLOYEE` | `EMPLOYEE_SELF_SERVICE` | `self_profile:read`, `self_attendance:read`, `self_leave:create`, `self_leave:read`, `self_payslip:read` |

> **Note:** An `HR` user with no roles assigned has zero operational permissions until an administrator (e.g., `CEO`) assigns one or more responsibility roles.

---

## 4. Effective Permission Resolution (Explicit Deny-Overrides-Grant)

At request time (or cached with short TTL + invalidation on role/permission change):

1. Load `User` with `userRoles -> role -> rolePermissions -> permission`, `userPermissions -> permission`, and `departmentScopes`.
2. Compute `effectivePermissions` with **explicit deny-overrides-grant** precedence:
   - **Step 1 (Role Grants):** Start with the union of all `Permission.code` values from `user.userRoles -> role.rolePermissions`.
   - **Step 2 (Explicit User Grants):** Add any `Permission.code` from `user.userPermissions` where `granted === true`.
   - **Step 3 (Explicit User Denies — Highest Precedence):** Remove any `Permission.code` from `user.userPermissions` where `granted === false`. An explicit deny ALWAYS overrides both role-based grants and any other grant.
3. Enforce **Ownership / Department Scope**:
   - For `self_*` routes, services/guards MUST filter queries by `employeeId = req.user.employeeId`.
   - For `PRODUCTION_MANAGER`, `employee:read` and `attendance:read` queries MUST be filtered by `departmentId IN (req.user.departmentScopeIds)` from `UserDepartmentScope` (extensible to shift/team/production-line scoping later).

---

## 5. Session & Token Lifecycle

- Refresh tokens are stored **only as cryptographic hashes** in `Session.refreshTokenHash` (never plaintext).
- Each refresh rotates the session: the old `Session` is marked with `revokedAt` and `replacedBySessionId` pointing to the new `Session`.
- Reuse of a revoked/rotated refresh token triggers revocation of the active session family.
- Password changes (including `mustChangePassword` onboarding completion) revoke all active `Session` records for the user.

---

## 6. NestJS Enforcement Pipeline

1. **`JwtAuthGuard`** (Global): Validates access JWT, loads `userId`, `category`, `employeeId`, `departmentScopeIds`, `mustChangePassword`, and `effectivePermissions` onto `request.user`.
2. **`PermissionsGuard`** (Global or Controller-level): Reads `@RequirePermissions('payroll:process')` metadata and verifies all required permissions exist in `request.user.effectivePermissions`.
3. **`UserCategoryGuard`** (Optional): Reads `@UserCategories(UserCategory.CEO, UserCategory.HR)` when an endpoint is strictly restricted by top-level category in addition to permissions.
4. **Service-Layer Scoping**: Controllers pass `request.user` to services so `EMPLOYEE` and `PRODUCTION_MANAGER` queries are always owner- or department-scoped at the database query level.

---

## 7. Secure Bootstrap & Idempotent Seeding

- **Idempotent RBAC Seed**: Built-in `Permission`s, `Role`s (`isSystem = true`), and `RolePermission`s are upserted idempotently by `code` so re-running the seed never duplicates records or overwrites custom roles.
- **Secure CEO Bootstrap**:
  - Initial CEO credentials (`CEO_USERNAME`, `CEO_EMAIL`, `CEO_INITIAL_PASSWORD`) MUST be supplied via environment variables or a secure secret manager—**never** hardcoded in source control.
  - The seed creates the initial `CEO` user only if no `CEO` user exists, hashes the password with a strong KDF (e.g., Argon2id or bcrypt), sets `mustChangePassword = true`, and assigns the `CEO` system role.
  - Clear or rotate `CEO_INITIAL_PASSWORD` immediately after first sign-in.
