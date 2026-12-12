# Proposal

## Why

Pi upstream sync detects Pi 1.10.0 but crashes before opening its draft because the proposal generator reads the deleted owned-pi-ui-foundation spec. Compilation failures and merge conflicts are already reported correctly; the missing spec hides those actionable upgrade reports and leaves A1 on Pi 1.5.2.

## What Changes

- Give upgrade scaffolding a maintained Pi maintenance capability instead of restoring the removed presentation-parity contract.
- Move the version-bearing requirement and its preserved scenarios through generated upgrade deltas, with the current 1.5.2 identity unchanged by this repair.
- Cover scaffold generation against the real maintained spec, failed and blocked gates, and existing change preservation; update the toolchain documentation.
- Keep the Pi 1.10.0 dependency and compatibility upgrade in a separate follow-up PR after the proposer repair.

## Capabilities

### New Capabilities

- `pi-upgrade-maintenance`: the recorded Pi package identity and reviewable upgrade proposals that preserve failed-gate evidence without relying on removed presentation specs.

### Modified Capabilities

None.

## Impact

Changes scripts/pi/propose-pi-upgrade.mjs, scripts/pi/pi-upgrade-report.mjs and its declaration, focused repository-governance tests, and docs/architecture/toolchain.md. The nightly schedule, draft ownership, account state, release publication, regression triage, and dependency pins are unchanged. PR 1005 remains separate pending a decision on its regression evidence.
