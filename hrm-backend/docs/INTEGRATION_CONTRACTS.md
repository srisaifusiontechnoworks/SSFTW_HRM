# HRM Cross-Module API Integration Contracts

This document defines the API integration boundaries between **Developer 1** (Core, Auth, RBAC, Employees, Departments, Designations, Attendance) and **Developer 2** (Leave, Shifts, Overtime, Payroll, Statutory, Food Management).

All modules share `Employee.id` as the canonical employee identifier. No module may duplicate Employee, Department, or Designation master data.

---

## 1. Employee Details (IMPLEMENTED)

- **Endpoint:** `GET /employees/:id` (and `GET /employees/me` for self-service)
- **Permissions:** `employee:read` (or authenticated self for `/me`)
- **Scope:** `SUPERVISOR` is restricted to `UserDepartmentScope` departments; `baseSalary` is omitted for `SUPERVISOR`.
- **Response:**
  ```json
  {
    "id": "uuid",
    "employeeCode": "EMP0001",
    "firstName": "string",
    "lastName": "string",
    "dateOfBirth": "ISO-8601 | null",
    "gender": "MALE | FEMALE | OTHER | null",
    "maritalStatus": "SINGLE | MARRIED | DIVORCED | WIDOWED | null",
    "bloodGroup": "A_POS | ... | null",
    "phone": "string | null",
    "address": "string | null",
    "emergencyContactName": "string | null",
    "emergencyContactPhone": "string | null",
    "designation": "string",
    "designationId": "uuid",
    "departmentId": "uuid",
    "employmentType": "FULL_TIME | PART_TIME | CONTRACT | INTERN | PROBATION",
    "employmentStatus": "ACTIVE | INACTIVE | SUSPENDED",
    "hireDate": "ISO-8601",
    "baseSalary": "decimal (omitted for SUPERVISOR)",
    "department": { "id": "uuid", "code": "string", "name": "string" },
    "designationRef": { "id": "uuid", "name": "string" },
    "guardians": [{ "id": "uuid", "priority": 1, "fullName": "string", "relationship": "string", "phone": "string", "address": "string | null" }],
    "user": { "id": "uuid", "username": "string", "email": "string | null", "category": "EMPLOYEE", "status": "ACTIVE", "mustChangePassword": true }
  }
  ```

---

## 2. Employee Attendance (IMPLEMENTED)

- **Endpoint:** `GET /attendance/employee/:employeeId` (and `GET /attendance/me`)
- **Permissions:** `attendance:read` (or `self_attendance:read` for `/me`)
- **Query Params:** `from` (YYYY-MM-DD), `to` (YYYY-MM-DD), `page`, `limit`
- **Response:** Paginated list of daily `Attendance` records (`id`, `employeeId`, `date`, `checkIn`, `checkOut`, `status`, `notes`, `punches`).

---

## 3. Employee Leave Balances & Requests (PROPOSED — Developer 2)

- **Endpoints:**
  - `GET /leave/employees/:employeeId/balances`
  - `GET /leave/employees/:employeeId/requests`
- **Permissions:** `leave:read` (or `self_leave:read` for own records)
- **Query Params:** `year`, `status`, `page`, `limit`
- **Expected Response:**
  - Balances: `[{ leaveType, allocated, used, pending, remaining }]`
  - Requests: Paginated `[{ id, employeeId, leaveType, startDate, endDate, days, status, reason }]`

---

## 4. Employee Shift Assignments (PROPOSED — Developer 2)

- **Endpoint:** `GET /shifts/employees/:employeeId`
- **Permissions:** `shift:read` (or `self_shift:read`)
- **Query Params:** `from`, `to`
- **Expected Response:** `[{ id, employeeId, shiftId, shiftName, startTime, endTime, effectiveFrom, effectiveTo }]`

---

## 5. Employee Overtime Records (PROPOSED — Developer 2)

- **Endpoint:** `GET /overtime/employees/:employeeId`
- **Permissions:** `overtime:read` (or `self_overtime:read`)
- **Query Params:** `from`, `to`, `status`, `page`, `limit`
- **Expected Response:** Paginated `[{ id, employeeId, date, hours, rateMultiplier, status, approvedBy }]`

---

## 6. Employee Payroll Summaries (PROPOSED — Developer 2)

- **Endpoint:** `GET /payroll/employees/:employeeId/payslips`
- **Permissions:** `payroll:read` (or `self_payroll:read`)
- **Query Params:** `year`, `month`, `page`, `limit`
- **Expected Response:** Paginated `[{ id, payrollRunId, employeeId, month, year, grossPay, deductions, netPay, status }]`
