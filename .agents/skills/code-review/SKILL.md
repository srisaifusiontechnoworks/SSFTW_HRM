---
name: code-review
description: Perform a read-only code review of SSFTW_HRM changes against docs/PROJECT_PLAN.md, DECISIONS.md, and AGENTS.md.
---

# Code Review

1. Inspect `git status` and `git diff` without modifying files or database records.
2. Verify scope is limited to the active numbered task in `CURRENT_PHASE.md` and `docs/PROJECT_PLAN.md`.
3. Check correctness, RBAC/security, transaction safety, and absence of regressions or duplicated logic.
4. Report concrete findings with file paths and line references.
