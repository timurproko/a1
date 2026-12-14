# Proposal

## Why

Stable release preparation currently prints one nearly identical warning for every commit without verified PR attribution. Large historical ranges bury useful release and validation output in repetitive warnings.

## What Changes

- Replace per-commit attribution warnings with one warning reporting the total number of fallback commits after history collection.
- Describe affected items as commits, not PRs, because their PR attribution is unverified; retain every existing commit-linked changelog entry.
- Emit no attribution warning when there are no fallbacks, and preserve verified recovery messages and all release validation gates.
- Update focused release tests and publication documentation for the compact warning.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `stable-release-preparation`: Replace the requirement for per-commit warning identities and reasons with one accurate fallback-count summary.

## Impact

- `scripts/release/release-workflow.mjs`: aggregate optional attribution fallback warnings in `collectReleaseChanges`.
- `test/repository-governance/release-history.test.ts` and related focused release tests: cover zero, single, many, mixed, and duplicate-attribution cases.
- `README.md` and `docs/ci-release-runbook.md`: explain the summary warning.
- No dependency, provenance, generated-note filtering, publication authority, or workflow progress changes. The reported broken-pipe messages and failed Windows validation are separate issues, not part of this change.
