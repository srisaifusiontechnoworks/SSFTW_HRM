# SSFTW_HRM — Decision Register

| ID | Decision | Status | Source |
| --- | --- | --- | --- |
| D-01 | HRM Core Operations (Phase 2) prioritized before Payroll (Phase 3), CRM (4), Inventory/Prod (5), Company/Reports (6) | `USER-APPROVED DECISION` | `DECISIONS.md` |
| D-02 | Strict Six-Phase Hierarchy preserved (`PROJECT_PLAN.md`) | `USER-APPROVED DECISION` | `DECISIONS.md` |
| D-03 | Isolated UAT DB `hrm_leave_e2e_test` only; `provision-uat.ts` aborts otherwise | `USER-APPROVED DECISION` | `DECISIONS.md` |
| D-04 | No hardcoded `UAT_DEFAULT_PASSWORD` | `USER-APPROVED DECISION` | `DECISIONS.md` |
| D-05 | CL Entitlement: 1/month, max 12/year, no carry-forward, all-or-nothing holiday bridging | `USER-APPROVED DECISION` | `DECISIONS.md` |
| D-06 | Self-approval prohibited across all roles | `USER-APPROVED DECISION` | `DECISIONS.md` |
| D-07 | CEO-only Leave Cancellation approval & CL Balance Adjustment | `USER-APPROVED DECISION` | `DECISIONS.md` |
| D-08 | HR/CEO-only Unauthorized Absence access (`GET /leaves/unauthorized-absences`) | `USER-APPROVED DECISION` | `DECISIONS.md` |
| D-09 | Biometric F09 raw punches (`attState = 255`) preserved in `BiometricRawPunch` without auto-forwarding | `USER-APPROVED DECISION` | Antigravity Phase 1.6 |
| D-10 | `PRODUCTION_MANAGER` category retired in favor of `MANAGER`, `PPC`, `SUPERVISOR` | `VERIFIED IN CURRENT SOURCE` | Migration `20261218232000_retire_production_manager_category` |
