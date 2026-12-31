# SSFTW HRM — Developer 2 Attendance Integration Handover

**Branch:** `feature/attendance-wip`  
**Operational Database:** `hrm_db`  
**Owner:** Developer 1 (Attendance & Shift Management)  
**Consumer:** Developer 2 (Overtime & Payroll)

---

## 1. Attendance Architecture & Processing Flow

The Attendance Calculation Engine is implemented in `hrm-backend/src/attendance/` as a modular 5-step pipeline:

```text
Punch Input (SimulatedBiometricService / future Biometric receiver)
  → Step A: ShiftResolutionService.resolveForPunch(employeeId, punchTimestamp)
  → Step B: PunchInterpretationService.interpretPunchesForShift(shiftContext, rawPunches)
  → Step C: AttendanceCalculationService.calculate(shiftContext, interpretation)
  → Step D: CalendarAndLeaveEvaluationService.evaluate(shiftContext, calculation)
  → Step E: OvertimeEligibilityService.prepareOvertimeInput(shiftContext, calculation, calendarLeave)
```

### Core Services
- **ShiftResolutionService** (`src/attendance/shift-resolution.service.ts`): Resolves individual `ShiftAssignmentRecord` or default `ShiftDefinition` (`isDefault: true, isActive: true`), associates overnight post-midnight punches (`<= shift.endTime`) with the previous starting `workDate`, and returns `UNASSIGNED` or `AMBIGUOUS` without inventing fallbacks.
- **PunchInterpretationService** (`src/attendance/punch-interpretation.service.ts`): Classifies first valid punch as `CHECK_IN`, final as `CHECK_OUT`, intermediate punches as `BREAK_PUNCH` (when `paidBreakMinutes > 0`) or `DUPLICATE_OR_UNEXPLAINED`, and flags rapid duplicates (within 2 minutes), early check-out (`EARLY_CHECK_OUT_HR_REVIEW`), and missing punches.
- **AttendanceCalculationService** (`src/attendance/attendance-calculation.service.ts`): Computes `scheduledDurationMinutes`, `grossElapsedMinutes`, `actualWorkingMinutes` (`= grossElapsedMinutes`, breaks are informational and not deducted), `actualBreakMinutes`, `lateCheckInMinutes`, `earlyCheckOutMinutes`, and HR→CEO four-hour grace-period configuration (`DAILY | WEEKLY | MONTHLY`).
- **CalendarAndLeaveEvaluationService** (`src/attendance/calendar-leave-evaluation.service.ts`): Evaluates `HolidayCalendar`, default Sunday `WEEKLY_OFF`, `SundayWorkService.isSundayWorkApprovedForEmployee()`, and `LeaveRequest` (`status: 'APPROVED'`), flagging `LEAVE_PUNCH_CONFLICT_HR_REVIEW` when punches exist on full-day leave.
- **OvertimeEligibilityService** (`src/attendance/overtime-eligibility.service.ts`): Prepares `OvertimeIntegrationPayload` for Developer 2 without calculating OT hours.
- **SimulatedBiometricService** (`src/attendance/simulated-biometric.service.ts`): HR-only (`actor.category === 'HR'`) raw punch input stored in `ShiftAuditLog` (`entityType: 'SIMULATED_BIOMETRIC_PUNCH'`).
- **AttendanceLedgerService** (`src/attendance/attendance-ledger.service.ts`): Aggregates Daily and Monthly Attendance Ledgers from `Attendance`, `HolidayCalendar`, `SundayWorkProposal`, and `LeaveRequest`.

---

## 2. Daily Attendance Ledger API

- **Method & Route:** `GET /attendance/ledger/daily`
- **Auth:** `JwtAuthGuard` + `@Permissions('attendance:read')`
- **Query Parameters:**
  - `date` (optional, `YYYY-MM-DD`, defaults to today UTC)
  - `departmentId` (optional)
  - `employeeId` (optional)
  - `status` (optional)

### `DailyLedgerRow` TypeScript Interface
```ts
export interface DailyLedgerRow {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentName: string | null;
  designationName: string | null;
  workDate: string;
  shiftCode: string | null;
  shiftName: string | null;
  actualCheckIn: string | null;
  actualCheckOut: string | null;
  scheduledMinutes: number;
  actualWorkingMinutes: number;
  breakMinutes: number;
  status: string;
  calendarContext: 'WORKING_DAY' | 'HOLIDAY' | 'WEEKLY_OFF' | 'APPROVED_SUNDAY_WORK';
  holidayName: string | null;
  leaveContext: {
    id: string;
    leaveType: string;
    isHalfDay: boolean;
    halfDaySession: string | null;
    isPaid: boolean | null;
  } | null;
  verificationStatus: 'VERIFIED' | 'UNVERIFIED';
  lockStatus: 'UNLOCKED';
  version: number;
  correctionReference: string | null;
  sourcePunchCount: number;
}
```

---

## 3. Monthly Attendance Ledger API

- **Method & Route:** `GET /attendance/ledger/monthly`
- **Auth:** `JwtAuthGuard` + `@Permissions('attendance:read')`
- **Query Parameters:**
  - `month` (optional, `YYYY-MM`, defaults to current month UTC)
  - `departmentId` (optional)
  - `employeeId` (optional)

### `MonthlyLedgerRow` TypeScript Interface
```ts
export interface MonthlyLedgerRow {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentName: string | null;
  designationName: string | null;
  month: string;
  calendarDays: number;
  scheduledWorkingDays: number;
  presentDays: number;
  absentDays: number;
  halfDays: number;
  holidays: number;
  weeklyOffs: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  missingPunchOrIncompleteDays: number;
  verifiedCount: number;
  unverifiedCount: number;
  lockedCount: number;
  unlockedCount: number;
  totalScheduledMinutes: number;
  totalActualWorkingMinutes: number;
  correctionCount: number;
}
```

- **Calendar days & leap years:** Computed via `new Date(Date.UTC(year, month, 0)).getUTCDate()`.
- **Scheduled working days:** `calendarDays - sundayCount - holidayCount`.

---

## 4. Overtime Input Contract

**Method:** `OvertimeEligibilityService.prepareOvertimeInput(shiftContext, calculation, calendarLeave)`

```ts
export interface OvertimeIntegrationPayload {
  employeeId: string;
  workDate: string | null;
  shiftCode: string | null;
  scheduledStartTime: string | null;
  scheduledEndTime: string | null;
  actualCheckIn: string | null;
  actualCheckOut: string | null;
  actualWorkingMinutes: number | null;
  calendarDayType: 'WORKING_DAY' | 'HOLIDAY' | 'WEEKLY_OFF' | 'APPROVED_SUNDAY_WORK';
  sundayWorkApproved: boolean;
  isOvertimeEligibleInput: boolean;
  ineligibilityReasons: string[];
}
```

- **Rules:** Only `calculation.status === 'PRESENT'` with valid `actualCheckIn` & `actualCheckOut` on a `WORKING_DAY` or `APPROVED_SUNDAY_WORK` (and not `ON_LEAVE`) sets `isOvertimeEligibleInput = true`. Early check-in is never automatically treated as OT.

---

## 5. Payroll Data Availability

| Category | Source | Status |
|---|---|---|
| Present / Absent / Half-day | `Attendance` | Available |
| Scheduled working days | `AttendanceLedgerService` | Available |
| Holidays / Weekly offs | `HolidayCalendar` + `SundayWorkProposal` | Available |
| Paid vs Unpaid leave | `LeaveRequest` (`LWP` vs other types) | Available |
| Verified / Locked status | `VERIFIED`/`UNVERIFIED`, `UNLOCKED` | Unverified/Unlocked (no locking rule) |
| Version / Correction ref | `version: 1` | Placeholder (no correction relation) |
| Calendar days & Working duration | `AttendanceLedgerService` | Available |

---

## 6. Physical Biometric Dependency

- **Current state:** `BiometricDevice`, `BiometricRawPunch`, `BiometricSyncLog`, `BiometricUserMapping`, and `biometric-forwarding.interface.ts` are **not** present on `feature/attendance-wip` or in `hrm_db`.
- **Integration path:** When merging with `feature/payroll`, forward validated raw punches `(employeeId, punchTimestamp)` into `ShiftResolutionService` → `PunchInterpretationService` → `AttendanceCalculationService` → `CalendarAndLeaveEvaluationService` → `OvertimeEligibilityService`.

---

## 7. Integration Checklist for Developer 2

- [ ] Consume `GET /attendance/ledger/daily` and `GET /attendance/ledger/monthly` instead of recalculating attendance.
- [ ] Consume `OvertimeEligibilityService.prepareOvertimeInput()` and respect `isOvertimeEligibleInput`.
- [ ] Merge ZKTeco F09 receiver (`BiometricRawPunch` / `BiometricUserMapping`) and forward punches into the Step A–E pipeline.
- [ ] Do not deduct paid breaks from `actualWorkingMinutes`.
