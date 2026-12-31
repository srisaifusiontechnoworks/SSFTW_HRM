---
name: testing-and-verification
description: Verify SSFTW_HRM changes with TypeScript checks, unit tests, isolated E2E tests, and frontend build/lint before marking any task done.
---

# Testing & Verification

1. Backend: run `npx tsc --noEmit`, `npm test`, and relevant E2E suites (`npm run test:e2e`) against `hrm_leave_e2e_test` only.
2. Frontend: run `npm run build` (`tsc -b && vite build`) and `npm run lint` (`oxlint`).
3. Automated API E2E tests are permitted and expected where relevant; browser-interaction manual UAT is performed by the user (do not use browser automation).
4. Report only directly observed post-edit test counts and results; never mark a task completed without verification.
