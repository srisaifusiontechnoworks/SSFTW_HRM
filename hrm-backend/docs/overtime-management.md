# Overtime Management v1 (`OvertimeModule`)

## 1. Overview
The Overtime Management module supports two distinct operational workflows integrated with `WorkflowModule` (`moduleType: 'OVERTIME'`):
- **Planned OT (`PLANNED`)**: Created by **PPC** with a required headcount and assigned Supervisor, staffed by the **Supervisor** with active OT-eligible employees, then reviewed sequentially.
- **Emergency OT (`EMERGENCY`)**: Created by **Supervisor** with eligible employees already assigned; eligible to start work immediately while still requiring full approval and attendance verification before payroll readiness.

## 2. Role Responsibilities
| Role | Capabilities |
|---|---|
| `CEO` / `CIO` | Final executive approval/rejection, rate proposal approval (`APPROVED` / `REJECTED`), attendance verification, OT eligibility management, full request visibility. |
| `HR` | HR-stage approval/rejection, full-interval attendance verification, OT rate proposal (`PENDING`), OT eligibility management (`Enable OT` / `Disable OT` in Employee Profile). |
| `MANAGER` | Department-scoped (`UserDepartmentScope` or assigned `DEPARTMENT_MANAGER` step) review (`APPROVED`, `REJECTED`, `RETURNED`) and standalone employee editing (`Edit Employees` / `Update`). |
| `PPC` | Create Planned OT (`POST /overtime/planned`), review/approve/reject/return Planned & Emergency OT at `PPC` stage, standalone employee editing (`Edit Employees` / `Update`). |
| `SUPERVISOR` | Assign eligible employees to Planned OT (`PATCH /overtime/requests/:id/assign`), create Emergency OT (`POST /overtime/emergency`), view assigned team OT requests. |
| `EMPLOYEE` | Self-service read-only view of own assigned OT requests, statistics, and workflow timeline. |

## 3. Workflows

### Planned OT Sequence
```mermaid
flowchart LR
  PPC1["PPC Creates Planned OT"] --> SUP["Supervisor Assigns Eligible Employees"]
  SUP --> PPC2["PPC Review"]
  PPC2 -->|Approve| MGR["Department Manager Review"]
  PPC2 -->|Return| SUP
  MGR -->|Approve| HR["HR Review"]
  MGR -->|Return| SUP
  HR -->|Approve| EXEC["CEO / CIO Final Approval"]
  EXEC -->|Approve| ATT["Attendance Verification"]
  ATT -->|Full Interval| PAY["PAYROLL_READY"]
```

### Emergency OT Sequence
```mermaid
flowchart LR
  SUP["Supervisor Creates Emergency OT (Work Eligible Immediately)"] --> PPC["PPC Review"]
  PPC -->|Approve| MGR["Department Manager Review"]
  MGR -->|Approve| HR["HR Review"]
  HR -->|Approve| EXEC["CEO / CIO Final Approval"]
  EXEC -->|Approve| ATT["Attendance Verification"]
  ATT -->|Full Interval| PAY["PAYROLL_READY"]
```

## 4. Data Model (`prisma/schema.prisma`)
- `OvertimeRequest`: Core request (`type`, `status`, `jobName`, `workDescription`, `jobCode`, `departmentId`, `reason`, `requiredEmployees`, `otDate`, `startTime`, `endTime`, `actualWorkStart`, `requesterUserId`, `supervisorUserId`, `rateMultiplierSnap`, `cancellationReason`, `cancelledById`, `cancelledAt`).
- `OvertimeAssignment`: Assigned employees (`overtimeRequestId`, `employeeId`, `shiftCode`, `attendanceStatus`, `attendanceNotes`), unique on `(overtimeRequestId, employeeId)`.
- `OvertimeAssignmentHistory`: Audit log of `SUPERVISOR_ASSIGNED` and `ASSIGNMENTS_EDITED` with `previousEmpIds`, `newEmpIds`, `actorUserId`, `reason`.
- `OvertimeEligibilityHistory`: Historical eligibility changes (`employeeId`, `previousEligible`, `eligible`, `reason`, `changedById`, `changedAt`).
- `OvertimeRateConfig`: Rate multiplier proposals (`rateMultiplier`, `effectiveFrom`, `reason`, `status`, `proposedById`, `reviewedById`, `reviewedAt`, `reviewRemarks`).

## 5. Key Business Rules & Limitations
- **Eligibility & Scope**: Only active employees marked OT-eligible in `OvertimeEligibilityHistory` and actively assigned to the Supervisor via `EmployeeSupervisorAssignment` can be assigned.
- **Immutability**: Employee assignments cannot be edited after final executive approval (`APPROVED_AWAITING_ATTENDANCE` / `PAYROLL_READY`).
- **Notification Idempotency**: Workflow stage notifications use cycle-aware keys (`wf-next:${history.id}:${instance.id}:step:${step.stepOrder}:${recipientUserId}`) so return/resubmission cycles generate fresh notifications without `P2002` collisions.
- **Attendance Dependency**: Full-interval verification checks `Attendance.checkIn` and `Attendance.checkOut` against the computed OT interval (including cross-midnight intervals).
