# Tasks

## 1. Exact-head post-merge validation without diagnostic interference

- [x] 1.1 Add the develop-only unfiltered push subscription, PR-or-push required aggregate naming, and event-isolated concurrency in `.github/workflows/ci.yml`; add `development-validation-events.test.ts` covering trigger boundaries, dispatch naming, cancellation isolation, immutable source wiring, and push aggregation despite PR-only jobs being skipped.
- [x] 1.2 Add or retain executable readiness, complete multi-commit before/head selection, conservative-owner/exemption, unavailable-history, stale-head, and non-success selected-outcome contracts in the relevant governance test files; run the focused changed tests and record their results without claiming hosted execution.
- [x] 1.3 Update the reviewed Development validation trigger inventory plus `docs/validation.md` and `docs/ci-release-runbook.md` to explain bounded post-merge checks, explicit exemptions/deferred owners, diagnostic isolation, and unchanged PR/release authority; verify inventory agreement and applicable documentation governance checks.
- [x] 1.4 Run relevant adjacent PR Full regression and release-approval regression contracts plus strict managed OpenSpec validation; record targeted results and the remaining post-merge observation gap without changing coverage, permissions, timeouts, budgets, or publication authorization.

## Focused implementation evidence

- Eight relevant Vitest files passed, 169 tests total: development-validation-events, development-validation-readiness, validation-impact, development-validation-required, modular-validation-aggregate, github-repository-governance, pr-full-regression, and release-approval (all under `test/repository-governance/`). No full local suite ran.
- `npm run build && npm run typecheck`, changed-file code documentation, release documentation, docs-sensitive governance, and strict `delivery openspec validate enable-develop-push-validation --type change --strict --no-interactive` passed. The governance regression confirmed the reviewed inventory matches local workflows without live settings writes.
- No hosted push execution is claimed before merge. The actual integrated-head push run and base-health observation remain the post-merge follow-up below; PR readiness, exhaustive cadence, release authority, permissions, timeouts, and budgets are unchanged.

## Workflow follow-up

- After merge, inspect the actual Development validation push run on the integrated develop SHA and its executed required aggregate; report pending, missing, failing, or unknown evidence truthfully rather than substituting a manual run.
- Verify the finalized archive and synced development-validation spec on the default branch before completing this task worktree.
