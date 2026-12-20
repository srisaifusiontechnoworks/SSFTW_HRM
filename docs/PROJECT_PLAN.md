# SSFTW_HRM ERP Project Plan

## 1. Foundation, Authentication & Access Control
- 1.1 Project scaffolding, PostgreSQL + Prisma schema, and NestJS + React/Vite setup (`Implemented – Verified in repo`)
- 1.2 Authentication (`POST /auth/login`, scrypt password hashing, JWT, `mustChangePassword` flow) (`Implemented – Verified in auth.spec.ts`)
- 1.3 Role-based access control (`PermissionsGuard`, `UserCategory`, roles & permissions) (`Implemented – Verified in rbac.spec.ts`)
- 1.4 Core layout, navigation, i18n (English, Tamil, Hindi), and shared UI components (`Implemented – Verified in repo`)

## 2. HRM Core Operations
- 2.1 Departments & Designations management (`Implemented – Verified in departments-designations.spec.ts`)
- 2.2 Employee directory, profiles, shift assignments, and supervisor assignments (`Implemented – Verified in employees.spec.ts`)
- 2.3 Attendance tracking, punch logs, CSV import, manual entry, and corrections (`Implemented – Verified in attendance.spec.ts`)
- 2.4 Leave Management – Calculation engine, holiday bridging, half-day session verification, and CL/LOP ledger (`Implemented – Pending UAT Acceptance`)
- 2.5 Leave Management – Multi-stage approval workflow (Employee → Supervisor → HR → CEO), Early Decision, CEO Override, and Cancellations (`Implemented – Pending UAT Acceptance`)
- 2.6 Leave Management – Web Push & In-App Notifications (`Implemented – Pending UAT Acceptance`)
- 2.7 Leave Management – UAT & Stabilization (`CLOSED` – Employee, Supervisor, HR, and CEO manual UAT + automated verification passed)
- 2.8 Browser Web Push Notification Configuration (`Open` – In-app notifications working; `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` unconfigured in dev/UAT)
- 2.9 Leave Management API Documentation (`CLOSED` – Swagger documentation for all 26 endpoints and `@ApiProperty`/`@ApiPropertyOptional` for all 11 DTOs, corrected authorization descriptions & response decorators, `hrm-backend/docs/LEAVE_API.md`, and updated Postman collection)

## 3. Payroll & Employee Benefits
- 3.1 Salary structures and payroll calculation integration with Attendance & Leave LOP (`Planned`)
- 3.2 Advances and loan deductions (`Planned`)
- 3.3 Overtime calculation and shift allowances (`Planned`)
- 3.4 Statutory deductions: PF (Provident Fund) and ESI (Employee State Insurance) (`Planned`)
- 3.5 Food, Snacks, and Tea allocation tracking and deductions (`Planned`)
- 3.6 Payslip generation, approvals, and employee payslip access (`Planned`)

## 4. CRM & Sales Management
- 4.1 Lead capture, qualification, and follow-up tracking (`Planned`)
- 4.2 Customer and account management (`Planned`)
- 4.3 Quotations and pricing proposals (`Planned`)
- 4.4 Sales orders and order fulfillment tracking (`Planned`)
- 4.5 Invoicing, payment tracking, and customer statements (`Planned`)

## 5. Inventory, Purchase & Production Operations
- 5.1 Raw material, work-in-progress, and finished goods inventory (`Planned`)
- 5.2 Supplier management and vendor master (`Planned`)
- 5.3 Purchase requisitions and purchase orders (`Planned`)
- 5.4 Goods receipt notes (GRN) and quality inspection (`Planned`)
- 5.5 Stock movements, transfers, and adjustments (`Planned`)
- 5.6 Metal fabrication & hardware production job tracking (`Planned`)

## 6. Company Management, Reports & Integration
- 6.1 Company management and organizational configuration (`Planned`)
- 6.2 Executive dashboards and cross-module reports (`Planned`)
- 6.3 Audit logs and compliance history (`Planned`)
- 6.4 Security monitoring and access reviews (`Planned`)
- 6.5 Cross-module integration and observability (`Planned`)
