# SSFTW_HRM — Consolidated Business Rules

---

## 1. Leave Management (`USER-APPROVED DECISION` — `DECISIONS.md`)

- **CL Entitlement**: 1 Casual Leave (CL) per month, max 12/year, no carry-forward; mid-month joiners receive monthly entitlement; half-day (`FIRST_HALF` / `SECOND_HALF`) supported.
- **All-or-Nothing CL Eligibility & Holiday Bridging**: Any holiday or weekly-off inside or immediately adjacent to an absence blocks CL for the entire request and converts connected holidays into LOP (with session-specific half-day attendance separation).
- **Mandatory Remarks**: Non-whitespace remarks/reason required for all leave applications and rejections.
- **Approval Workflows**:
  - Employee → Supervisor → HR (`hrReview`) → CEO (`finalReview`).
  - Production Manager → HR Exception (`exceptionReview`) → CEO (`finalReview`).
  - HR → CEO (`finalReview`).
  - CEO Early Decision (`earlyDecision`) requires explicit warning confirmation and preserves pending earlier stages.
  - CEO Override (`ceoOverride`) strictly limited to Case A (Employee rejected by assigned Supervisor with verified `supervisorReviewedById`) and Case B (Production Manager rejected by HR exception).
- **Self-Approval Prohibition**: No user can approve or reject their own leave request.
- **CEO-Only Cancellation Approval**: Cancellations route directly to CEO (`LEAVE_CANCELLATION_REQUESTED`). HR has no cancellation approval/rejection role.
- **CEO-Only CL Balance Adjustment**: `POST /leaves/balances/adjustments` is CEO-only; CEO cannot adjust own balance.
- **Unauthorized Absence Access**: `GET /leaves/unauthorized-absences` is HR and CEO only.

---

## 2. Payroll & Advance Recovery (`REPORTED IN ANTIGRAVITY HISTORY` & `VERIFIED IN CURRENT SOURCE`)

- **Per-Day Salary**: `gross / calendarDays` (nearest-rupee rounding on final net salary in `payroll-calculator.ts`).
- **LOP Deduction**: `perDay / 8` per hour/unit as configured in `payroll-calculator.ts`.
- **Overtime (OT) Pay**: `perDay / 9 * 1.5`.
- **Advance & Loan Separation**: Loan and Salary Advance recoveries are tracked and allocated separately (`SINGLE_PAYMENT` and `MONTHLY_INSTALLMENT` modes, fixed monthly rupee cap).
- **Draft Isolation**: Draft payroll runs create allocations without reserving or settling installments; reservations occur on approval, and actual settlement occurs on `recordPayment()`.

---

## 3. Biometric Attendance (`REPORTED IN ANTIGRAVITY HISTORY`)

- **Device PINs ≠ Employee Codes**: Biometric device PINs require explicit `BiometricUserMapping` (`NYU7254100357`).
- **Uninterpreted `attState = 255`**: F09 raw punches with `attState = 255` are preserved in `BiometricRawPunch` and not auto-forwarded as explicit IN/OUT without policy.

---

## 4. UAT & Database Isolation (`USER-APPROVED DECISION` — `DECISIONS.md`)

- `scripts/provision-uat.ts` must abort if `DATABASE_URL` does not exact-match `hrm_leave_e2e_test`.
- `UAT_DEFAULT_PASSWORD` must be supplied via environment variable, never hardcoded or logged.
