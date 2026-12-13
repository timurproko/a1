# Proposal

## Why

Development validation currently runs on pull requests and manual dispatch, but never on pushes to `develop`; its non-PR aggregate is also diagnostic-only. Consequently, shared base-health inspection cannot find successful product-gate evidence for the actual integrated default-branch head, even when PR validation passed.

## What Changes

- Run the existing Development validation workflow on pushes to `develop`, without path filters or enabling other branch/tag push runs.
- Emit `Development validation required` for PR and push runs; retain the distinct diagnostic aggregate for manual dispatch.
- Separate concurrency groups by event so a manual diagnostic cannot cancel post-merge validation, while newer pushes can supersede older push runs.
- Reuse the existing exact-head selection, push-before comparison, conservative non-PR owner selection, evidence checks, explicit exemptions, and bounded validation matrix.
- Add workflow regression coverage and update the reviewed trigger inventory and validation documentation; preserve PR finalization and stable publication authorization.

## Capabilities

### New Capabilities

- `development-validation`: Event-specific development validation and exact integrated-head evidence, distinct from manual diagnostics and publication authorization.

### Modified Capabilities

None. Stable candidate validation and publication requirements do not change.

## Impact

- `.github/workflows/ci.yml`: push subscription, aggregate naming, and event-isolated concurrency.
- `config/github-repository-governance.json`: reviewed workflow trigger inventory.
- `test/repository-governance/`: targeted workflow/event, readiness, selection, and aggregate regression contracts.
- `docs/validation.md` and `docs/ci-release-runbook.md`: trigger behavior and evidence interpretation.
- No dependency, product runtime, permission, branch-protection, release workflow, owner-cadence, timeout, or budget changes. Shared delivery tooling is inspected but not modified.
