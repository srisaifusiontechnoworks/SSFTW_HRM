# Leave Management API Reference

- **Base URL**: `http://localhost:3000`
- **Swagger / OpenAPI**: `GET /api/docs`
- **Postman Collection**: `hrm-backend/docs/postman/leave-management.postman_collection.json`
- **Authentication**: Bearer JWT (`Authorization: Bearer <token>`). All 26 endpoints require `JwtAuthGuard` + `PermissionsGuard`.

---

## 1. Role & Permission Matrix (26 Endpoints)

| # | Method & Route | Permission | EMPLOYEE | PRODUCTION_MANAGER | HR | CEO |
|---|---|---|---|---|---|---|
| 1 | `POST /leaves/apply` | `self_leave:create` | Allowed | Allowed | Allowed | Denied (no Employee) |
| 2 | `GET /leaves/my-requests` | `self_leave:read` | Allowed | Allowed | Allowed | Denied (no Employee) |
| 3 | `GET /leaves/my-requests/:id` | `self_leave:read` | Own only | Own only | Own only | Denied |
| 4 | `GET /leaves/my-balance` | `self_leave:read` | Allowed | Allowed | Allowed | Denied |
| 5 | `GET /leaves/my-history` | `self_leave:read` | Allowed | Allowed | Allowed | Denied |
| 6 | `POST /leaves/my-requests/:id/cancellation` | `self_leave:create` | Own `APPROVED` | Own `APPROVED` | Own `APPROVED` | Denied |
| 7 | `GET /leaves/requests` | `leave:read` | Denied | Assigned (`supervisorId`) | Allowed (excl. own) | Allowed (excl. own) |
| 8 | `GET /leaves/requests/:id` | `leave:read` | Denied | Assigned (`supervisorId`) | Allowed | Allowed |
| 9 | `PATCH /leaves/requests/:id/supervisor-review` | `leave:approve` | Denied | Assigned (not own) | Denied | Denied |
| 10 | `PATCH /leaves/requests/:id/early-decision` | `leave:approve` | Denied | Denied | Denied | **CEO only** |
| 11 | `PATCH /leaves/requests/:id/hr-review` | `leave:approve` | Denied | Denied | Allowed (not own) | Allowed (not own) |
| 12 | `PATCH /leaves/requests/:id/exception-review` | `leave:approve` | Denied | Denied | Allowed (not own) | Allowed (not own) |
| 13 | `PATCH /leaves/requests/:id/final-review` | `leave:approve` | Denied | Denied | Allowed (not own) | Allowed (not own) |
| 14 | `PATCH /leaves/requests/:id/ceo-override` | `leave:approve` | Denied | Denied | Denied | **CEO only (Case A/B)** |
| 15 | `GET /leaves/cancellations` | `leave:read` | Denied | Denied | Denied (`403`) | **CEO only** |
| 16 | `PATCH /leaves/cancellations/:id/review` | `leave:approve` | Denied | Denied | Denied (`403`) | **CEO only** |
| 17 | `POST /leaves/supervisors/assign` | `leave:approve` | Denied | Denied | Allowed | Allowed |
| 18 | `GET /leaves/supervisors/:employeeId` | `leave:read` | Denied | Assigned | Allowed | Allowed |
| 19 | `POST /leaves/shifts/assign` | `leave:approve` | Denied | Denied | Allowed | Allowed |
| 20 | `POST /leaves/probation-eligibility` | `leave:approve` | Denied | Denied | Denied | **CEO only** |
| 21 | `POST /leaves/absence-regularization` | `leave:approve` | Denied | Denied | Allowed (not own) | Allowed (not own) |
| 22 | `GET /leaves/unauthorized-absences` | `leave:read` | Denied (`403`) | Denied (`403`) | **HR / CEO only** | **HR / CEO only** |
| 23 | `POST /leaves/balances/adjustments` | `leave:approve` | Denied | Denied | Denied (`403`) | **CEO only (not own)** |
| 24 | `GET /leaves/balances/:employeeId` | `leave:read` | Denied | Assigned | Allowed | Allowed |
| 25 | `GET /leaves/summary/:employeeId` | `leave:read` | Denied (`403`) | Assigned | Allowed | Allowed |
| 26 | `GET /leaves/transactions/:employeeId` | `leave:read` | Denied (`403`) | Assigned | Allowed | Allowed |

---

## 2. Business Rules
- **CL Entitlement**: 1 CL per month, max 12/year, no carry-forward; half-day (`FIRST_HALF` / `SECOND_HALF`) supported.
- **Pending Reservations & Net Consumed CL**: Pending requests reserve CL (`reservedCl`). `consumedCl` in balance/summary responses is net consumed CL: `max(0, grossConsumedCl - restoredCl)`.
- **Holiday & Weekly-Off Bridging**: Any holiday or weekly-off inside or immediately adjacent to a continuous full-day absence blocks CL for the entire request and converts connected holidays into `BRIDGED_LOP`.
- **Approval & Override Workflows**:
  - Employee → Supervisor (`supervisor-review`) → HR (`hr-review`) → CEO (`final-review`).
  - Production Manager → HR Exception (`exception-review`) → CEO (`final-review`).
  - HR → CEO (`final-review`).
  - CEO Early Decision (`early-decision`) and CEO Override (`ceo-override`, strictly Case A / Case B).
  - Self-approval, self-regularization, and self-adjustment are blocked (`403`).
- **CEO-Only Cancellations**: Only CEO can list and approve/reject cancellations; HR receives `403`. `requestCancellation()` enqueues `LEAVE_CANCELLATION_REQUESTED` to active CEOs; `reviewCancellation()` enqueues `LEAVE_CANCELLATION_APPROVED` / `LEAVE_CANCELLATION_REJECTED` to the requesting employee.
- **Exact-Date LOP Regularization**: Multi-day `MARK_LOP` requires `selectedDates` (`0.5` or `1` per date, sum === `lopDays`). Protected by `pg_advisory_xact_lock` + overlap check (`409 Conflict`).
- **Notifications**: In-app notifications and `NotificationOutbox` retries work; browser Web Push requires `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (safely disabled when unconfigured).

---

## 3. Sanitized Request & Response Examples

### Apply Leave (`POST /leaves/apply` → `201 Created`)
```json
{
  "startDate": "2027-01-11",
  "endDate": "2027-01-11",
  "isHalfDay": false,
  "reason": "Personal work"
}
```
Response:
```json
{
  "id": "lr-example-1",
  "employeeId": "emp-example-1",
  "durationDays": 1,
  "clDays": 1,
  "lopDays": 0,
  "bridgedDays": 0,
  "status": "PENDING",
  "supervisorStatus": "PENDING",
  "hrStatus": "PENDING",
  "finalStatus": "PENDING"
}
```

### Standard Error Format (`400` / `401` / `403` / `404` / `409`)
```json
{
  "statusCode": 403,
  "message": "Only CEO can approve or reject cancellations",
  "error": "Forbidden"
}
```
