# Proposal

## Why

Stable preparation still emits raw Windows broken-pipe messages during optional historical PR enrichment. A verified live response for commit `a9f3ec5db49a` is 1,285,537 bytes because it includes file patches, exceeding the subprocess reader's default 1 MiB buffer even though the required metadata is only 12,122 bytes.

## What Changes

- Project historical commit responses to the metadata actually needed for equivalence verification before the subprocess output reaches Node.
- Give optional history queries a bounded, captured-output subprocess boundary so errors cannot leak raw pipe diagnostics into the release terminal.
- Preserve the single fallback-count warning, every fallback changelog entry, verified recovery notices, and all provenance and publication gates.
- Cover oversized patch responses, failed or malformed evidence, quiet subprocess options, and unchanged mandatory failures in focused tests; document the behavior.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `stable-release-preparation`: Require compact, bounded, quiet optional historical evidence reads without weakening attribution proof or mandatory release checks.

## Impact

- `scripts/release/release-history.mjs`: metadata projection for historical commit reads.
- `scripts/release/release-workflow.mjs`: quiet bounded subprocess boundary used only for changelog enrichment.
- `test/repository-governance/release-history.test.ts`, focused runtime tests, and existing release-command tests.
- `docs/ci-release-runbook.md`: explain compact optional evidence and summarized fallback failures.
- No new dependencies, global subprocess-default changes, publication requests, workflow reruns, or Windows test relaxations. The independent failed color integration test remains separate work.
