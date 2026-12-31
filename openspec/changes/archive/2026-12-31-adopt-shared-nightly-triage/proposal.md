# Proposal

## Why

a1 triages a failed nightly with its own scripts, which open `fix/nightly-regression-<date>` pull requests in a layout no other repository uses, and its pull-request validation keeps a separate Full regression path that only those repair branches can select. The other repositories on the shared delivery workflow already use the reusable nightly triage in `timurproko/MyWorkflows`, which also reruns a run whose jobs never got a hosted runner. The nightly of 2026-12-27 and 2026-12-31 failed only because the macOS 15 lane never got a runner, and a1's triage cannot recover from that.

## What Changes

- Replace `.github/workflows/nightly-regression-triage.yml` with `.github/workflows/nightly-triage.yml`, a caller of the shared `nightly-triage.yml` for scheduled Full regression and Publish runs on `develop`. A failed night opens or comments on one draft `fix/nightly-<date>` pull request labelled `nightly-failure`, as in the other repositories.
- Let the shared runner recovery rerun a scheduled Full regression whose only failures are jobs GitHub never gave a hosted runner, up to attempt three and always rerunning every job. Publish runs and hand-dispatched triage get no automatic rerun.
- Remove a1's own triage scripts and their tests, and the PR-attached Full regression selection and verification that only served its repair branches.
- Keep the startup-budget verdict over the three most recent runs: `scripts/release/startup-budget-trend.mjs` stays, and the shared triage runs it through its trend hook.
- Keep a1's test suites, Full regression lanes, gates, budgets and timeouts unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `development-validation`: pull-request validation no longer selects PR-attached Full regression for nightly repair branches, and scheduled nightly failures are triaged by the shared workflow.

## Impact

- `.github/workflows/nightly-triage.yml` (new), `.github/workflows/nightly-regression-triage.yml` (removed), `.github/workflows/ci.yml` (the `Select PR Full regression` and `PR Full regression` jobs and the aggregate's selection steps removed).
- Removed: `scripts/release/propose-regression-fix.mjs`, `scripts/release/regression-triage-report.mjs`, `scripts/release/pr-full-regression.mjs`, their declarations and their four test files.
- `config/github-repository-governance.json`, `scripts/governance/github-repository-governance.mjs` and its test: the new caller is a reviewed shared workflow reference, and `issues` permissions are inventoried.
- `scripts/release/release-notes.mjs` and its test: the shared triage's draft title is omitted from release notes like the earlier generated repair titles.
- `config/validation-suites.json` and the suite-list tests: the removed test leaves `fast-resource-sensitive`.
- `docs/ci-release-runbook.md` and `docs/validation.md`.
- Depends on two MyWorkflows changes landing first: runner recovery in the reusable nightly triage, and its trend hook and per-workflow green notes.
