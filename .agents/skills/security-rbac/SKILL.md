---
name: security-rbac
description: Enforce SSFTW_HRM authentication, UserCategory/PermissionsGuard RBAC, and self-approval/isolation rules.
---

# Security & RBAC

1. Follow `DECISIONS.md` and `AGENTS.md` for `PermissionsGuard`, `UserCategory` (`CEO`, `HR`, `PRODUCTION_MANAGER`, `EMPLOYEE`), and `mustChangePassword` handling.
2. Enforce authorization on backend endpoints—never rely solely on frontend button hiding.
3. Preserve self-approval prohibitions (no user may approve or reject their own leave or scoped action).
4. Never log credentials, tokens, password hashes, or full `DATABASE_URL` strings.
