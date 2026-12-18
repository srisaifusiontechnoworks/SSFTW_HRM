---
name: frontend-testing-and-qa
description: Verify SSFTW_HRM frontend changes using TypeScript, Vite build, oxlint, and structured QA without conflating automated checks with manual browser UAT.
---

# Frontend Testing & QA

1. **Currently Executable Checks**: `hrm-frontend` does **not** have Vitest or React Testing Library installed. Always run:
   - `npx tsc -b`
   - `npm run build` (`tsc -b && vite build`)
   - `npm run lint` (`oxlint`)
2. **Do Not Assume Missing Tools**: Never claim component/hook unit tests ran unless a test runner is explicitly installed in `hrm-frontend/package.json` (propose installing Vitest + React Testing Library as a separate approved task if needed).
3. **Regression Audit Checklist**: Inspect `AuthContext` hydration, `RoleRoute` / dispatcher mapping, loading/empty/error/success states, duplicate-submission guards, stale-response protection, and responsive/accessible markup.
4. **Automated Checks vs Manual Browser UAT**:
   - **Antigravity**: Runs `tsc -b`, `vite build`, `oxlint`, backend API E2E tests, and static/regression code audits.
   - **User**: Performs browser-interaction manual UAT (logging in as each role, verifying rendered UI and workflows). Never use browser automation for manual UAT.
