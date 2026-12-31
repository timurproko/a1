# Tasks

## 1. a1's Nightly triage calls the shared MyWorkflows nightly triage with runner recovery for scheduled Full regression

- [x] 1.1 Replace `nightly-regression-triage.yml` with `nightly-triage.yml`, a caller of the shared reusable workflow for scheduled Full regression and Publish runs, granting both shared jobs' permissions and setting `ignore_jobs`, `rerun: all` and a per-workflow `max_attempt`.
- [x] 1.2 Recognise the caller in the governance inventory as a trusted shared workflow only while it runs no steps, inventory `issues` permissions, and allow its `@main` reference beside the delivery one; cover both in the governance test.
- [x] 1.3 Keep the shared triage's `fix(ci): nightly failure <date>` title out of release notes, like the earlier generated repair titles, with a release-notes test case.

## 2. a1's own triage scripts and the PR-attached Full regression selection for its repair branches are removed

- [x] 2.1 Remove `propose-regression-fix.mjs`, `regression-triage-report.mjs`, `pr-full-regression.mjs`, their declarations and their four test files.
- [x] 2.2 Remove the `Select PR Full regression` and `PR Full regression` jobs and the aggregate's selection steps from `ci.yml`, and update the event contract test, the governance definition, the suite lists and the shard test.
- [x] 2.3 Update `docs/ci-release-runbook.md` and `docs/validation.md` for the shared triage and the removed PR-attached path.

## 3. The startup-budget verdict over three runs runs through the shared triage's trend hook

- [x] 3.1 Wire `scripts/release/startup-budget-trend.mjs` into the caller through the shared trend hook, with the startup evidence it reads, and cover its command-line entry with a test.
- [x] 3.2 Document the hook in `docs/validation.md` and the runbook.
