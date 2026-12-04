# Proposal

## Why

a1 has no separate shared review-label caller, so review and check-completion events do not reach the shared advisory reconciliation workflow. Adopt the audited MyWorkflows integration without changing release reopening, product validation, or live repository settings.

## What Changes

- Add `.github/workflows/review-labels.yml` from the shared caller template, changing only its producer list to `Development validation`, `Delivery`, `Full regression`, `Complete regression implementation`, and `Stable candidate validation`.
- Extend `.github/protection.json` with the review-label caller and the seven audited workflow-policy events, preserving every existing default/master/release declaration and release-reopening coverage.
- Keep the local workflow governance inventory, inspector, and focused contracts consistent with the new read-only shared caller; document its advisory boundary and the separately authorized settings follow-ups.
- Leave delivery and product-CI event subscriptions unchanged, including release-reopening success-only forwarding. Do not apply settings, dispatch workflows, or write labels.

## Capabilities

### New Capabilities

None. This is repository tooling adoption; `.openspec.yaml` explicitly skips specs. Label policy remains owned by MyWorkflows, not a duplicated repository-local delivery rule.

### Modified Capabilities

None. The existing product specifications do not describe repository Actions integration and no product behavior changes.

## Impact

Planned edits are confined to the new caller, `.github/protection.json`, the workflow-only portions of `config/github-repository-governance.json` and its inspector/contracts, focused caller/protection contracts, and the relevant CI runbook explanation. No dependency, CLI, runtime, release-publication, or required-check changes are proposed.

Live policy 16059 needs a separately authorized update after merge. Develop push validation and removal of the product-CI `edited` trigger belong to a separate prerequisite PR; only after that lands and is verified may the person separately authorize relaxing develop ruleset 21140393. Neither settings operation is part of this change.
