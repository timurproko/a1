# Proposal

## Why

Stable preparation for v0.3.0 stopped when GitHub could not allocate a macOS hosted runner, although the other validation lanes passed. The CLI recognizes this infrastructure failure but requires a manual restart that currently dispatches another complete validation run.

## What Changes

- Automatically request failed-job reruns of the same stable candidate run when all primary failures are proven hosted-runner allocation failures with no executed steps.
- Allow at most two retries, with bounded backoff and an attempt ceiling retained across command restarts; preserve successful jobs and the exact candidate package rather than redispatching the full workflow.
- Resume an eligible failed run when preparation is invoked again, and continue displaying progress only after GitHub acknowledges a newer run attempt.
- Preserve terminal failure reporting for test failures, ordinary cancellations, missing evidence, exhausted retries, and rejected retry requests. Keep development publication and native human Publish release unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `stable-release-preparation`: Bounded automatic recovery of verified hosted-runner allocation failures during source-bound candidate validation.

## Impact

- `scripts/release/publication-client.mjs` and its declaration file: structured allocation evidence, eligible failed-run reuse, retry admission, backoff, and attempt-aware observation.
- `scripts/release/release-workflow.mjs` and related declarations if necessary: carry exact source identity through observation.
- `test/repository-governance/publication-client.test.ts` and release workflow contracts: deterministic retry, resume, safety, and display coverage.
- `README.md` and `docs/ci-release-runbook.md`: explain automatic infrastructure recovery and its limits.
- Uses the authenticated GitHub Actions failed-jobs rerun API; no hosted-runner configuration, token scope, package dependency, validation coverage, or publication authority changes.
