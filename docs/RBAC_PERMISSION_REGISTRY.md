# SSFTW_HRM — Authoritative RBAC Permission Registry

## 1. Document Purpose and Authority
This document is the single authoritative RBAC Permission Registry for **SSFTW_HRM** across all six ERP phases. It records every permission code discovered in backend controllers, role provisioning scripts, and approved business rules.

## 2. Registry Ownership and Maintenance Rules
- **Maintained by**: Engineering & Product Owner.
- **Continuous Maintenance Rule**: Every future task that creates a module, adds an API endpoint/screen, changes an approval workflow, or introduces a permission **must** update `docs/RBAC_PERMISSION_REGISTRY.md` before completion.
- **Strict Rule**: Never grant blanket permissions, never infer database state from source mappings, and mark unresolved decisions as `REVIEW`.
- **CEO/CIO Equality Invariant**: CEO and CIO must have identical RBAC permission assignments across all 64 existing permission codes; service-level CEO-only workflow restrictions (e.g., Leave Cancellation, CL Balance Adjustment) remain enforced in backend services.

## 3. Version and Change History
| Version | Date | Author | Summary |
|---|---|---|---|
| v1.0 | 2026-12-25 | Antigravity Audit | Initial authoritative registry from `feature/payroll` (`c9478a7`), 64 controller permission codes |
| v1.1 | 2026-12-25 | Antigravity Gap Audit | Added Biometric/Notifications auth classification, 7-category matrix, `REVIEW` flags for disbursement/repayment/payment, and appendices |
| v1.2 | 2026-12-25 | Antigravity Final Reconciliation | Added full 64-row 7-category matrix, Leave/OT/Advance/Payroll/Biometric/Notifications reconciliation, and Sections 19–20 |
| v1.3 | 2026-12-25 | Antigravity Security Audit | Added evidence labels, scrutiny of 8 high-risk grants, Biometric `BIOMETRIC_ALLOWED_SERIALS` & Notifications `@CurrentUser().id` boundaries |
| v1.4 | 2026-12-25 | Antigravity Closure | Added Database Mapping Readiness Summary (Section 21) and closed v1.4 for Product Owner approval |
| v1.5 | 2026-12-25 | Antigravity Authority Correction | Corrected 7 scrutinized entries (`REVIEW` where unestablished), set `overtime:approve` CIO=`DENY`, and refined Section 21 readiness |
| v1.6 | 2026-12-25 | Antigravity CEO/CIO Equality | Enforced 64/64 CEO/CIO RBAC equality across all matrix rows while preserving service-level CEO-only workflow rules |
| v1.7 | 2026-12-25 | Antigravity Focused Correction | Updated CIO definition, set `employee_identity:verify` to `REVIEW`, synchronized Sections 7, 16, 18, 20, and 21 |
| v1.8 | 2026-12-25 | Antigravity Backend Evidence Audit | Verified `advance:policy_manage` (`PASS`: HR/CEO only), `overtime:verify_attendance` (`PARTIAL`: `isTopExecutive` allows CIO), `overtime:approve` (`PARTIAL`: `reviewOt` uses `isTopExecutive` while `reviewInvestigation`/`reviewAmendment` enforce `CEO`-only) |

## 4. Authorization Architecture
- **Stack**: `JwtAuthGuard` + `PermissionsGuard` (`@Permissions(...)` decorator) + service-level ownership/department/assignment scope checks.
- **Precedence**: Explicit `UserPermission.granted = false` overrides any `RolePermission` grant.

## 5. Seven User Category Definitions
1. **CEO**: Executive oversight, final approvals, overrides, financial governance.
2. **CIO**: CEO and CIO have identical base RBAC permission assignments across the existing permission catalogue. Specific business operations may remain restricted by approved service-level, workflow, ownership, and separation-of-duty rules. Identical role permissions do not override those restrictions.
3. **HR**: Employee administration, leave/attendance/payroll processing, grace-period config (distinct from executive approval/payment).
4. **MANAGER**: Department-scoped employee and operational approvals/oversight.
5. **PPC**: Production planning, Planned OT creation, shift/OT coordination.
6. **SUPERVISOR**: Assigned-employee operations, attendance/leave workflows, emergency OT, mismatch investigation.
7. **EMPLOYEE**: Self-service only (own profile, identity, documents, attendance, shifts, leave, OT, advance, payslips).

## 6. Complete Module Inventory
- **Foundation**: `auth`, `users`, `roles`, `workflow`, `notifications`
- **HRM**: `employees` (incl. identity & documents), `departments`, `designations`, `attendance`, `shifts`, `leaves`
- **Payroll & Benefits**: `overtime`, `advance`, `payroll`, `biometric`
- **Operations**: `production`
- **Planned (Phase 4–6)**: CRM & Sales, Inventory/Purchase, Company Management/Reports (`PROPOSED`)

## 7. Master Permission Catalogue (64 Existing Controller Codes)

### Foundation (`users`, `roles`, `workflow`)
| Code | Module | Operation | Scope | Sensitivity |
|---|---|---|---|---|
| `users:manage` | Users | Manage | Global | Critical |
| `roles:manage` | Roles | Manage | Global | Critical |
| `workflow:read_assigned` | Workflow | Read | Assigned | Normal |
| `workflow:act_assigned` | Workflow | Act | Assigned | High |

### Employees, Identity, Documents, Departments, Designations
| Code | Module | Operation | Scope | Sensitivity |
|---|---|---|---|---|
| `employee:read` | Employees | Read | Global / Dept | Normal |
| `employee:manage` | Employees | Create/Update | Global | High |
| `employee_identity:read` | Identity | Read (Masked) | Global | High |
| `employee_identity:read_unmasked` | Identity | Read (Unmasked) | Global | Critical |
| `employee_identity:manage` | Identity | Upsert | Global | High |
| `employee_identity:verify` | Identity | Verify/Reject | Global | Critical |
| `employee_document:read` | Documents | List | Global | High |
| `employee_document:upload` | Documents | Upload | Global | High |
| `employee_document:download` | Documents | Download/Preview | Global | High |
| `employee_document:manage` | Documents | Update/Delete | Global | Critical |
| `department:read` | Departments | Read | Global | Normal |
| `department:manage` | Departments | Manage | Global | High |
| `designation:read` | Designations | Read | Global | Normal |
| `designation:manage` | Designations | Manage | Global | High |

### Attendance, Shifts, Leave
| Code | Module | Operation | Scope | Sensitivity |
|---|---|---|---|---|
| `self_attendance:read` | Attendance | Read | Self | Normal |
| `self_attendance:punch` | Attendance | Check-in/out | Self | Normal |
| `attendance:read` | Attendance | Read | Global / Dept | Normal |
| `attendance:manage` | Attendance | Manage/Import | Global | High |
| `self_shift:read` | Shifts | Read | Self | Normal |
| `shift:read` | Shifts | Read | Global / Dept | Normal |
| `shift:create` | Shifts | Create | Global | High |
| `shift:manage` | Shifts | Manage | Global | High |
| `shift:assign` | Shifts | Assign | Dept / Ops | High |
| `shift:approve` | Shifts | Approve | Executive/HR | High |
| `self_leave:create` | Leave | Create | Self | Normal |
| `self_leave:read` | Leave | Read | Self | Normal |
| `leave:read` | Leave | Read | Global / Dept / Assigned | Normal |
| `leave:approve` | Leave | Approve/Reject | Workflow | High |

### Overtime (`overtime`)
| Code | Module | Operation | Scope | Sensitivity |
|---|---|---|---|---|
| `overtime:lookup` | Overtime | Lookup | Ops | Normal |
| `overtime:read` | Overtime | Read | Self / Dept / Global | Normal |
| `overtime:create_planned` | Overtime | Create Planned | PPC | Normal |
| `overtime:create_emergency` | Overtime | Create Emergency | Supervisor | Normal |
| `overtime:assign_employees` | Overtime | Assign | Supervisor / PPC | Normal |
| `overtime:approve` | Overtime | Approve/Reject/Review | Workflow | High |
| `overtime:verify_attendance` | Overtime | Verify Attendance | HR / CEO | High |
| `overtime:cancel` | Overtime | Cancel | Workflow | High |
| `overtime:eligibility_read` | Overtime | Read Eligibility | HR / Ops | Normal |
| `overtime:eligibility_manage` | Overtime | Manage Eligibility | HR | High |
| `overtime:rate_read` | Overtime | Read Rates | HR / CEO / CIO | Normal |
| `overtime:rate_manage` | Overtime | Propose Rate / Grace | HR | High |
| `overtime:rate_approve` | Overtime | Approve Rate | CEO / CIO | Critical |

### Advance & Loan (`advance`)
| Code | Module | Operation | Scope | Sensitivity |
|---|---|---|---|---|
| `advance:self_read` | Advance | Read | Self | Normal |
| `advance:self_apply` | Advance | Apply | Self | Normal |
| `advance:read` | Advance | Read | HR / CEO / CIO | High |
| `advance:financial_read` | Advance | Financial Read | HR / CEO / CIO | High |
| `advance:executive_read` | Advance | Executive Read | CEO / CIO | High |
| `advance:salary_component_read` | Advance | Salary Read | HR | High |
| `advance:policy_manage` | Advance | Policy Manage | HR | Critical |
| `advance:approve_executive` | Advance | Executive Approve | CEO / CIO | Critical |
| `advance:disburse` | Advance | Disburse | HR | Critical |
| `advance:repayment_manage` | Advance | Repayment | HR | Critical |
| `advance:repayment_reverse` | Advance | Reverse Repayment | CEO | Critical |

### Payroll (`payroll`) & Production (`production`)
| Code | Module | Operation | Scope | Sensitivity |
|---|---|---|---|---|
| `self_payslip:read` | Payroll | Read Payslip | Self | Normal |
| `payroll:read` | Payroll | Read Runs/Config | HR / CEO / CIO | High |
| `payroll:structure_manage` | Payroll | Salary Structures | HR | Critical |
| `payroll:process` | Payroll | Create Run / Config | HR | Critical |
| `payroll:approve_executive` | Payroll | Approve / Adjust | CEO / CIO | Critical |
| `payroll:pay` | Payroll | Record Payment | HR | Critical |
| `production:read` | Production | Read | Ops | Normal |
| `production:manage` | Production | Manage | Ops | High |

## 8. Category-Wise Permission Matrix (64 Codes × 7 Categories)

| Code | CEO | CIO | HR | MANAGER | PPC | SUPERVISOR | EMPLOYEE | Notes / Conditions |
|---|---|---|---|---|---|---|---|---|
| `users:manage` | `GRANT` | `GRANT` | `REVIEW` | `DENY` | `DENY` | `DENY` | `DENY` | HR `REVIEW` (combines employee & system user admin) |
| `roles:manage` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | `DENY` | RBAC governance |
| `workflow:read_assigned` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `DENY` | Assigned workflow items only |
| `workflow:act_assigned` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `DENY` | Assigned stage + no self-approval |
| `employee:read` | `GRANT` | `GRANT` | `GRANT` | `CONDITIONAL` | `REVIEW` | `CONDITIONAL` | `DENY` | Manager: dept scope; PPC: `REVIEW` (broad vs lookup); Sup: assigned |
| `employee:manage` | `GRANT` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | HR/CEO/CIO employee master |
| `employee_identity:read` | `GRANT` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | Employee uses `/employees/me/identity` |
| `employee_identity:read_unmasked` | `GRANT` | `GRANT` | `CONDITIONAL` | `DENY` | `DENY` | `DENY` | `DENY` | Sensitive PII |
| `employee_identity:manage` | `GRANT` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | Masked upsert |
| `employee_identity:verify` | `REVIEW` | `REVIEW` | `DENY` | `DENY` | `DENY` | `DENY` | `DENY` | Authority not explicitly established (`REVIEW`) |
| `employee_document:read` | `GRANT` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | Employee uses `/employees/me/documents` |
| `employee_document:upload` | `GRANT` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | Admin/HR upload |
| `employee_document:download` | `GRANT` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | Employee uses `/employees/me/documents/:id/*` |
| `employee_document:manage` | `GRANT` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | Update/delete metadata |
| `department:read` | `GRANT` | `GRANT` | `GRANT` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `DENY` | Org read |
| `department:manage` | `GRANT` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | Org structure |
| `designation:read` | `GRANT` | `GRANT` | `GRANT` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `DENY` | Org read |
| `designation:manage` | `GRANT` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | Org structure |
| `self_attendance:read` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `GRANT` | Own attendance only |
| `self_attendance:punch` | `NOT APPLICABLE` | `NOT APPLICABLE` | `CONDITIONAL` | `REVIEW` | `REVIEW` | `REVIEW` | `GRANT` | Own check-in/out |
| `attendance:read` | `GRANT` | `GRANT` | `GRANT` | `CONDITIONAL` | `DENY` | `CONDITIONAL` | `DENY` | Manager: dept; Sup: assigned |
| `attendance:manage` | `GRANT` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | Manual/CSV attendance |
| `self_shift:read` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `GRANT` | Own shift schedule |
| `shift:read` | `GRANT` | `GRANT` | `GRANT` | `CONDITIONAL` | `GRANT` | `CONDITIONAL` | `DENY` | Shift schedules |
| `shift:create` | `GRANT` | `GRANT` | `GRANT` | `DENY` | `REVIEW` | `DENY` | `DENY` | PPC `REVIEW` (coordination vs shift admin) |
| `shift:manage` | `GRANT` | `GRANT` | `GRANT` | `DENY` | `REVIEW` | `DENY` | `DENY` | PPC `REVIEW` (coordination vs shift admin) |
| `shift:assign` | `GRANT` | `GRANT` | `GRANT` | `CONDITIONAL` | `GRANT` | `CONDITIONAL` | `DENY` | Shift assignments |
| `shift:approve` | `GRANT` | `GRANT` | `CONDITIONAL` | `DENY` | `CONDITIONAL` | `DENY` | `DENY` | Stage-specific approval |
| `self_leave:create` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `GRANT` | Own leave application |
| `self_leave:read` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `GRANT` | Own leave history |
| `leave:read` | `GRANT` | `GRANT` | `GRANT` | `CONDITIONAL` | `DENY` | `CONDITIONAL` | `DENY` | Unauthorized absences: HR/CEO only |
| `leave:approve` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `DENY` | `CONDITIONAL` | `DENY` | Stage-specific; CEO-only cancel/CL-adj/override enforced in service |
| `overtime:lookup` | `GRANT` | `GRANT` | `GRANT` | `CONDITIONAL` | `GRANT` | `CONDITIONAL` | `DENY` | OT supervisor/employee lookup |
| `overtime:read` | `GRANT` | `GRANT` | `GRANT` | `CONDITIONAL` | `GRANT` | `CONDITIONAL` | `CONDITIONAL` | Employee: own OT only |
| `overtime:create_planned` | `DENY` | `DENY` | `DENY` | `DENY` | `GRANT` | `DENY` | `DENY` | PPC Planned OT & amendments |
| `overtime:create_emergency` | `DENY` | `DENY` | `DENY` | `DENY` | `DENY` | `GRANT` | `DENY` | Supervisor Emergency OT |
| `overtime:assign_employees` | `DENY` | `DENY` | `DENY` | `DENY` | `CONDITIONAL` | `CONDITIONAL` | `DENY` | Assigned scope |
| `overtime:approve` | `CONDITIONAL` | `CONDITIONAL` | `DENY` | `CONDITIONAL` | `CONDITIONAL` | `DENY` | `DENY` | `PPC → Manager → CEO` stage-enforced in service |
| `overtime:verify_attendance` | `GRANT` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | Manual verification |
| `overtime:cancel` | `CONDITIONAL` | `CONDITIONAL` | `DENY` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `DENY` | Planned: `PPC→Mgr→CEO`; Emergency preserved |
| `overtime:eligibility_read` | `GRANT` | `GRANT` | `GRANT` | `CONDITIONAL` | `GRANT` | `CONDITIONAL` | `DENY` | Employee OT eligibility |
| `overtime:eligibility_manage` | `GRANT` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | HR/CEO/CIO eligibility |
| `overtime:rate_read` | `GRANT` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | OT rate & grace config |
| `overtime:rate_manage` | `DENY` | `DENY` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | HR proposes rate & sets grace |
| `overtime:rate_approve` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | `DENY` | Executive rate approval |
| `advance:self_read` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `GRANT` | Own advance/loan only |
| `advance:self_apply` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `GRANT` | Own advance/loan application |
| `advance:read` | `GRANT` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | Company-wide advance read |
| `advance:financial_read` | `GRANT` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | Financial summary |
| `advance:executive_read` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | `DENY` | Executive queue |
| `advance:salary_component_read` | `GRANT` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | Salary component read |
| `advance:policy_manage` | `GRANT` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | Recovery config (service enforces HR/CEO) |
| `advance:approve_executive` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | `DENY` | Executive approval |
| `advance:disburse` | `REVIEW` | `REVIEW` | `REVIEW` | `DENY` | `DENY` | `DENY` | `DENY` | Pending PO authority decision |
| `advance:repayment_manage` | `REVIEW` | `REVIEW` | `REVIEW` | `DENY` | `DENY` | `DENY` | `DENY` | Pending PO authority decision |
| `advance:repayment_reverse` | `REVIEW` | `REVIEW` | `REVIEW` | `DENY` | `DENY` | `DENY` | `DENY` | Pending PO authority decision |
| `self_payslip:read` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `CONDITIONAL` | `GRANT` | Own payslips only |
| `payroll:read` | `GRANT` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | Runs & config |
| `payroll:structure_manage` | `REVIEW` | `REVIEW` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | HR salary structures; CEO/CIO `REVIEW` |
| `payroll:process` | `DENY` | `DENY` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | HR prepares/processes |
| `payroll:approve_executive` | `GRANT` | `GRANT` | `DENY` | `DENY` | `DENY` | `DENY` | `DENY` | Executive approval & post-approval adj |
| `payroll:pay` | `REVIEW` | `REVIEW` | `REVIEW` | `DENY` | `DENY` | `DENY` | `DENY` | Pending PO authority decision |
| `production:read` | `GRANT` | `GRANT` | `DENY` | `CONDITIONAL` | `GRANT` | `REVIEW` | `DENY` | Supervisor grant under `REVIEW` |
| `production:manage` | `DENY` | `DENY` | `DENY` | `CONDITIONAL` | `GRANT` | `REVIEW` | `DENY` | Supervisor grant under `REVIEW` |

## 9. Module-Wise Permission Requirements
See Section 7 tables above; all 64 controller `@Permissions(...)` decorators map 1:1 to their owning module.

## 10. Data Ownership and Scope Rules
- **Self**: `employee.userId === user.id` (Attendance, Shifts, Payslips, Identity `/me`, Documents `/me`).
- **Supervisor**: Assigned employees only (`supervisorId`).
- **Manager**: `UserDepartmentScope` (`departmentScopeIds`).

## 11. Approval and Separation-of-Duty Rules
- Self-approval is prohibited across Leave, Overtime, Advance, and Payroll.
- Overtime investigations & Planned OT amendments/cancellations require `Supervisor/PPC → Manager → CEO`.

## 12. Sensitive Permission Register
- Critical permissions requiring strict separation of duties: `users:manage`, `roles:manage`, `employee_identity:read_unmasked`, `employee_identity:verify`, `employee_document:manage`, `payroll:structure_manage`, `payroll:process`, `payroll:approve_executive`, `payroll:pay`, `advance:disburse`, `advance:repayment_manage`, `advance:repayment_reverse`, `advance:approve_executive`, `overtime:rate_approve`.

## 13. Existing Permission Implementation Inventory
- All 64 codes exist as `@Permissions(...)` decorators in `hrm-backend/src/**/*.controller.ts`.

## 14. Missing or Inconsistent Permission Definitions
- `GET /employees/me/activity` is not yet implemented (`GET /employees/:employeeId/activity` requires `employee:read`).

## 15. Proposed Permissions for Future Modules (`PROPOSED`)
- Phase 4 (CRM & Sales), Phase 5 (Inventory & Purchase), Phase 6 (Company Reports): `PROPOSED` — to be defined when module specs are approved.

## 16. Unresolved Product Owner Decisions (`REVIEW`)
1. Employee-visible event classification for `GET /employees/me/activity`.
2. Production module (`production:read` / `production:manage`) grants for `SUPERVISOR` in `hrm_leave_e2e_test`.

## 17. Verification and Testing Requirements
- Every permission must be verified via `PermissionsGuard` unit/E2E tests, cross-employee denial tests, and explicit `UserPermission.granted = false` override tests.

## 18. Change Log
- `2026-12-25` (v1.0): Created `docs/RBAC_PERMISSION_REGISTRY.md` (64 controller `@Permissions` codes).
- `2026-12-25` (v1.1): Added Biometric ADMS (`NO_PERMISSION_REQUIRED` — device allowlist) and Notifications (`NO_PERMISSION_REQUIRED` — `JwtAuthGuard` + `@CurrentUser()`), removed non-existent `Finance` category, and flagged `advance:disburse`, `advance:repayment_manage`, `advance:repayment_reverse`, and `payroll:pay` as `REVIEW` pending explicit PO authority decision.
- `2026-12-25` (v1.2): Completed full 64-row × 7-category matrix (`GRANT`/`CONDITIONAL`/`DENY`/`REVIEW`/`NOT APPLICABLE`) and added Sections 19–20.
- `2026-12-25` (v1.3): Added evidence-confidence labels (`VERIFIED IN SOURCE`, `DOCUMENTED BUSINESS RULE`, `TEST VERIFIED`, `REVIEW`, `NOT VERIFIED`), scrutinized 8 specific grants (`users:manage` HR, `employee:read` PPC, `shift:create`/`shift:manage` PPC, `payroll:structure_manage` CEO, `employee_identity:verify` CIO, `advance:policy_manage` HR/CEO, `advance:approve_executive` CIO), and documented Biometric `BIOMETRIC_ALLOWED_SERIALS` and Notifications `@CurrentUser().id` isolation.
- `2026-12-25` (v1.4): Added Section 21 Database Mapping Readiness Summary.
- `2026-12-25` (v1.5): Updated 7 scrutinized entries to `REVIEW` where unestablished.
- `2026-12-25` (v1.6): Enforced 64/64 CEO/CIO RBAC matrix parity.
- `2026-12-25` (v1.7): Updated Section 5 CIO definition, set `employee_identity:verify` to `REVIEW` for both CEO/CIO, reconciled `advance:approve_executive` wording, and synchronized Sections 18, 20, and 21.
- `2026-12-25` (v1.8): Added Stage 3 backend enforcement audit results: `advance:policy_manage` (`AdvanceService.configureRecovery:687` enforces HR/CEO only — `PASS`), `overtime:verify_attendance` (`OvertimeService.verifyAttendance:756` uses `isTopExecutive` allowing CIO — `PARTIAL`), `overtime:approve` (`OvertimeLifecycleService.reviewInvestigation` enforces `CEO`-only, `OvertimeService.reviewOt:642` uses `isTopExecutive` — `PARTIAL`).

## 19. Evidence and Audit Methodology
- Extracted all 64 `@Permissions(...)` decorators from `hrm-backend/src/**/*.controller.ts`, cross-checked against `scripts/backfill-user-roles.ts`, `biometric.controller.ts`, `notifications.controller.ts`, `CURRENT_PHASE.md`, and `DECISIONS.md`.

## 20. Implementation Coverage and Limitations
- **Verified in Source**: All 64 controller permission codes, Biometric ADMS allowlist, Notifications `JwtAuthGuard`.
- **Pending PO Approval (`REVIEW`)**: `advance:disburse`, `advance:repayment_manage`, `advance:repayment_reverse`, `payroll:pay`, `production:read`/`production:manage` for `SUPERVISOR`, and `GET /employees/me/activity` event classification.

## 21. Database Mapping Readiness Summary
1. **`READY FOR FUTURE MAPPING`** (target `hrm_leave_e2e_test`, after PO approval): Established self-service (`self_*`, `advance:self_*`), core HRM (`employee:manage`, `department:*`, `designation:*`, `attendance:*`, `shift:read`/`shift:assign`, `leave:*`), `overtime:*` (excluding `REVIEW`), `advance:policy_manage` (HR/CEO recovery config), and `payroll:read`/`payroll:process`/`payroll:approve_executive`.
2. **`BLOCKED — AUTHORITY REVIEW`**: `advance:disburse`, `advance:repayment_manage`, `advance:repayment_reverse`, `payroll:pay`, `SUPERVISOR` `production:*`, `HR` `users:manage`, `PPC` `employee:read`/`shift:create`/`shift:manage`, `CEO` `payroll:structure_manage`, `CIO` `employee_identity:verify`/`advance:approve_executive`, and `GET /employees/me/activity`.
3. **Target Database**: `hrm_leave_e2e_test` (`NOT VERIFIED — DATABASE STATE` in this documentation-only task; no DB reads/writes performed).

---

## Appendix A — Non-`@Permissions` Modules (`NO_PERMISSION_REQUIRED`)
- **Biometric ADMS (`biometric.controller.ts`)**: `GET/POST cdata`, `GET getrequest`, `POST devicecmd`, `GET ping` — device-facing ADMS endpoints (`BIOMETRIC_ALLOWED_SERIALS` allowlist, no user JWT/RBAC).
- **Notifications (`notifications.controller.ts`)**: `@UseGuards(JwtAuthGuard)` only — `push/vapid-public-key`, `push/subscribe`, `push/deactivate`, `in-app`, `in-app/:id/read` scoped to `@CurrentUser().id`.

## Appendix B — Module Audit Status
- **Auth/RBAC, Employees/Identity/Documents, Departments/Designations, Attendance, Shifts, Leave, Overtime, Advance, Payroll, Production**: `EXISTING_PERMISSION` (64 codes reconciled).
- **Activity Self-Service (`GET /employees/me/activity`)**: `MISSING_PERMISSION` / `REVIEW` (admin `employee:read` endpoint suppressed for `EMPLOYEE`).
- **Phases 4–6 (CRM, Inventory/Purchase, Company Reports)**: `PROPOSED`.
