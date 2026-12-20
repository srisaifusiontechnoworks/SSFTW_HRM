---
name: react-frontend-engineering
description: Build and maintain SSFTW_HRM React 19, TypeScript 7, Vite 8, and Tailwind CSS 4 frontend pages, hooks, and role-based routes.
---

# React Frontend Engineering

1. **Stack & Structure**: Follow the existing `hrm-frontend` stack (React 19, TypeScript 7, Vite 8, Tailwind CSS 4, `react-router-dom` v7, `axios`, `lucide-react`) and role-based page folders (`src/pages/employee/`, `src/pages/supervisor/`, `src/pages/hr/`, `src/pages/ceo/`).
2. **API & Errors**: Reuse `src/api/client.ts` (`apiClient`, `extractApiErrorMessage`) and module API files (`src/api/leaves.ts`, etc.). Never create duplicate Axios clients.
3. **Auth & Role Routing**: Wait for `AuthContext` hydration (`isLoading === false && user !== null`) before fetching user-scoped data or dispatching routes. Guard routes with `RoleRoute` and dispatchers (`LeaveRoleDispatcher`) for `EMPLOYEE`, `PRODUCTION_MANAGER`, `HR`, and `CEO`. Preserve `mustChangePassword` handling.
4. **Backend-Authoritative RBAC**: Frontend role checks only control UI/navigation. Never treat frontend checks as a replacement for backend `JwtAuthGuard` and `PermissionsGuard`.
5. **State, Guards & Lifecycle**: Reuse shared hooks (`useLeaveMyData`) and UI components (`EnterpriseCard`, `StatCard`, `StatusBadge`, `src/components/leaves/`). Enforce `submitting` / `isRegularizing` guards, request-sequence refs for rapid month/filter changes, and unmount guards.
6. **Build & Lint**: Verify every change with `npx tsc -b`, `npm run build`, and `npm run lint` (`oxlint`). Follow `erp-module-builder` one-task-at-a-time governance.
