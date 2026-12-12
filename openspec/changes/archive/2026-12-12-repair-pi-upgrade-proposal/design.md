# Design

## Context

See proposal.md for motivation. The latest failing scheduled run is https://github.com/timurproko/a1/actions/runs/48973580430. The proposer catches gate failures and records them, then aborts outside that protection while reading openspec/specs/owned-pi-ui-foundation/spec.md. That capability no longer exists. The pure renderer and its tests still encode its path and presentation requirement heading. Current tests pass synthetic old spec text, so they cannot detect the removed repository input.

## Goals / Non-Goals

Goals: restore complete, truthful upgrade drafts against a maintained contract; detect repository-input drift in focused tests; preserve reviewer edits and current reporting semantics.

Non-goals: changing the Pi pin, resolving Pi 1.10.0 API or vendored conflicts, reintroducing a promise of complete upstream presentation parity, changing workflow permissions or schedules, altering regression triage, or closing PR 1005.

## Decisions

### Use a dedicated maintained capability

Add pi-upgrade-maintenance with a version-bearing identity requirement and proposal behavior. It records the existing 1.5.2 version and b4afdddf44e059c67ccf5097e5317d913521b470 commit. Wire the proposer and pure scaffold renderer to this spec and its exact identity requirement. Render a MODIFIED delta replacing only the previous identity and preserving all scenarios. Generated proposals name this capability in proposal.md and write their delta beneath specs/pi-upgrade-maintenance/.

Restoring the deleted UI foundation would resurrect unrelated presentation requirements. Silently omitting the delta would hide a broken contract. Generic capability discovery would add ambiguity to a generator with one intentional identity requirement. Use an explicit maintained input and fail clearly if that input itself is malformed; do not pretend arbitrary scaffold errors are successful upgrades.

### Preserve actionable failures and existing artifacts

Retain current per-step failed/blocked semantics, unchanged draft outcomes, report/comment rendering, and the guard that does not overwrite an existing change directory. A missing retired presentation spec is not an error. Add a testable boundary for reading the maintained input and writing a missing scaffold only if needed; avoid executing package installs, network evaluation, or broad gates in focused tests.

### Exercise the actual maintained input

Replace old synthetic foundation fixtures with the maintenance identity requirement. Add a repository-backed test reading the actual maintained spec, plus filesystem cases proving the retired spec is absent without failure, a complete new scaffold is written, and an existing reviewer scaffold is preserved. After finalization the repository-backed test reads openspec/specs/pi-upgrade-maintenance/spec.md; before finalization it can locate this linked change's ADDED capability explicitly rather than restoring the retired file. Cover full scenario retention, neighboring requirement exclusion, candidate version and commit replacement, metadata and delivery linkage, failed/blocked report retention, and a clear malformed-input diagnostic.

## Risks / Trade-offs

- A generated draft is not a compatible upgrade: retain every failed or blocked verdict and unchecked implementation outcome.
- The maintained main spec arrives through finalization: tests and scaffold helpers need an explicit, narrow pre-finalization source for this first change only, not an unrestricted fallback in production.
- Pi 1.10.0 introduces real adoption work: the follow-up upgrade PR must resolve compilation, ten currently observed vendored conflicts, inventories and feature dispositions before acceptance.

## Migration Plan

Land this repair without dependency changes. After its new capability is finalized, the scheduled proposer can generate the Pi 1.10.0 draft using that main spec. Continue the separate versioned upgrade PR with the existing ownership safeguards. Reverting the repair restores the known missing-input failure and is not an engine rollback.
