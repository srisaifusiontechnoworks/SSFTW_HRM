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
   - No `HR` user is assumed to have access to payroll, accounts, or attendance by default—access is strictly derived from their assigned `RolePermission`s (and optional `UserPermission` overrides).
3. **Separate `User` and `Employee` Models (1-to-1)**:
   - `User` holds authentication credentials, `category`, `status`, and RBAC assignments (`UserRole`, `UserPermission`).
   - `Employee` holds HR domain data (`employeeCode`, `designation`, `departmentId`, `baseSalary`, `hireDate`, etc.) and has a mandatory unique `userId` foreign key to `User`.
   - Every employee receives individual login credentials.
4. **Least Privilege & Resource Scoping**:
   - Permissions are granular (`resource:action`, e.g. `payroll:process`, `attendance:manage`).
   - `EMPLOYEE` users are restricted to self-service permissions (`self:*`) and data-scoped to `resource.employeeId === currentUser.employeeId`.
   - `PRODUCTION_MANAGER` users are restricted to production-related functionality and authorized employee/attendance views, with no access to payroll or system settings unless explicitly granted.

---

## 2. Permission Model (`resource:action`)

| Domain | Permission Code | Description |
| :--- | :--- | :--- |
| **System & RBAC** | `system:settings:manage` | Manage global system settings |
| | `users:manage` | Create/update/deactivate users & credentials |
| | `roles:manage` | Create/edit roles & assign permissions |
| | `reports:company:read` | Access company-wide executive reports |
| **Employee Admin** | `employee:read` | View employee directory & profiles |
| | `employee:manage` | Create/update employee records |
| **Attendance** | `attendance:read` | View employee attendance records |
| | `attendance:manage` | Record/edit/import attendance |
| **Leave** | `leave:read` | View leave requests |
| | `leave:approve` | Approve or reject leave requests |
| **Payroll** | `payroll:read` | View payroll runs and payslips |
| | `payroll:process` | Create/calculate/approve payroll runs |
| **Accounts** | `accounts:read` | View accounts & financial HR entries |
| | `accounts:manage` | Manage accounts-related HR operations |
| **Production** | `production:read` | View production operations |
| | `production:manage` | Manage production-related workflows |
| **Self-Service** | `self:profile:read` | View own employee profile |
| | `self:attendance:read` | View own attendance history |
| | `self:leave:create` | Submit own leave requests |
| | `self:leave:read` | View own leave requests |
| | `self:payslip:read` | View/download own payslips |

---

## 3. Default Role-to-Permission Mapping

| `UserCategory` | Default / Configurable Roles | Granted Permissions |
| :--- | :--- | :--- |
| `CEO` | `CEO` | All system, RBAC, company-wide reports, and authorized HRM permissions |
| `HR` | `HR_EMPLOYEE_ADMIN` *(assignable)* | `employee:read`, `employee:manage`, `leave:read`, `leave:approve` |
| `HR` | `HR_ATTENDANCE` *(assignable)* | `attendance:read`, `attendance:manage`, `employee:read` |
| `HR` | `HR_PAYROLL` *(assignable)* | `payroll:read`, `payroll:process`, `employee:read` |
| `HR` | `HR_ACCOUNTS` *(assignable)* | `accounts:read`, `accounts:manage`, `payroll:read` |
| `PRODUCTION_MANAGER` | `PRODUCTION_MANAGER` | `production:read`, `production:manage`, `employee:read` *(scoped)*, `attendance:read` *(scoped)* |
| `EMPLOYEE` | `EMPLOYEE_SELF_SERVICE` | `self:profile:read`, `self:attendance:read`, `self:leave:create`, `self:leave:read`, `self:payslip:read` |

> **Note:** An `HR` user with no roles assigned has zero operational permissions until an administrator (e.g., `CEO`) assigns one or more responsibility roles.

---

## 4. Effective Permission Resolution

At request time (or cached in JWT/Redis with short TTL + invalidation on role/permission change):

1. Load `User` with `userRoles -> role -> rolePermissions -> permission` and `userPermissions -> permission`.
2. Compute `effectivePermissions`:
   - Start with the union of all `RolePermission` codes from `user.userRoles`.
   - Apply `UserPermission` overrides:
     - `granted = true` adds the permission.
     - `granted = false` removes the permission (explicit deny).
3. Enforce **Ownership / Scope**:
   - For `self:*` routes, services/guards MUST filter queries by `employeeId = req.user.employeeId`.
   - For `PRODUCTION_MANAGER`, `employee:read` and `attendance:read` queries MUST be scoped to authorized departments/teams (e.g., production departments) unless broader access is explicitly granted.

---

## 5. NestJS Enforcement Pipeline

1. **`JwtAuthGuard`** (Global): Validates JWT, loads `userId`, `category`, `employeeId`, and `effectivePermissions` onto `request.user`.
2. **`PermissionsGuard`** (Global or Controller-level): Reads `@RequirePermissions('payroll:process')` metadata and verifies all required permissions exist in `request.user.effectivePermissions`.
3. **`UserCategoryGuard`** (Optional): Reads `@UserCategories(UserCategory.CEO, UserCategory.HR)` when an endpoint is strictly restricted by top-level category in addition to permissions.
4. **Service-Layer Scoping**: Controllers pass `request.user` to services so `EMPLOYEE` and `PRODUCTION_MANAGER` queries are always tenant/owner-scoped at the database query level.
