# Design

## Context

See `proposal.md` for motivation. At the task base, `.github/workflows/delivery.yml` forwards successful `Release reopening auto-merge` completions in addition to the standard delivery events. `.github/protection.json` declares the custom develop gate, merge and squash methods, master protection, release-tag App bypass, and both existing privileged caller paths. These are intentional and must survive unchanged.

The local governance test inventories every workflow and permits the moving-main shared delivery reference explicitly. Its inspector does not yet recognize review/check/status event keys or the separate shared review-label caller. Simply copying the caller would fail that inventory and immutable-reference contract; narrowly extending this existing integration is necessary, not a settings apply.

## Goals / Non-Goals

**Goals:** Keep the new advisory event path separate from required delivery/product validation, maintain an accurate read-only workflow authority inventory, and preserve the audited declaration semantics.

**Non-Goals:** No new label implementation or local delivery policy; no live label writes, sweeps, dispatches, secrets, permissions settings, Actions-policy writes, ruleset writes, required-check changes, develop push validation, or product-CI `edited` trigger changes.

## Decisions

### Use the exact shared caller with only the audited producer substitution

Copy `templates/review-labels-caller.yml` from current MyWorkflows as `.github/workflows/review-labels.yml`. Keep the reusable workflow at `@main`, the existing `DELIVERY_BOT_APP_ID` and `DELIVERY_BOT_PRIVATE_KEY` mappings, all template event/action types, five read-only permissions, and no local steps or token escalation.

Set `workflow_run.workflows` to `[Development validation, Delivery, Full regression, Complete regression implementation, Stable candidate validation]`. Never subscribe to Review labels itself or a wildcard. Do not merge this subscription into delivery or CI: those required workflows must not receive label/check-only triggers, even through skipped jobs.

### Extend declarations rather than normalize a1 to generic defaults

Use the audited `a1-protection.proposed.json` semantics exactly. Keep the three branch/tag entries intact. Add `.github/workflows/review-labels.yml` alongside delivery and release-reopening in the workflow-events entry; use `pull_request_target`, `workflow_dispatch`, `pull_request_review`, `workflow_run`, `check_run`, `check_suite`, and `status`. The declaration's dispatch event preserves existing callers; the new review template itself does not add dispatch.

Leave `.github/workflows/delivery.yml`, `.github/workflows/ci.yml`, and `.github/workflows/release-reopening-auto-merge.yml` unchanged. In particular retain the delivery job's successful-completion condition. Replacing the delivery caller with the literal shared template is rejected because it would remove release refresh behavior.

### Extend only workflow governance support required by this caller

Add the new caller's workflow record to `config/github-repository-governance.json`, leaving repository settings and all other policy surfaces untouched. Extend `scripts/governance/github-repository-governance.mjs` to inspect the four newly encountered review/check/status event keys and recognize the exact trusted shared review-label caller, rejecting alternative refs or local executable steps. Record only its shared advisory authority; no publication or merge authority is introduced.

Extend the existing governance contracts with that inventory and exact reusable-reference exception. Add focused caller/protection contracts for event types, producer names, read permissions, credential mapping, no self/wildcard subscriptions, preserved declaration fields, and unchanged release-reopening forwarding/isolation. Use the repository's YAML parser and stable expected template semantics rather than fetching moving network content in tests. No full local suite is needed.

Update only the relevant CI runbook explanation to distinguish the advisory caller and desired policy declaration from applied live settings. Keep the shared workflow as the only delivery-policy authority.

## Risks / Trade-offs

- [Live policy 16059 lacks the new review event coverage] → Report the exact pending settings command; do not claim installed caller YAML proves successful startup or apply it during implementation.
- [The shared caller tracks moving main] → This matches the audited integration and existing delivery caller; do not pin only one side of the reusable/tooling pair.
- [Accidental release or merge-rule normalization] → Focused contracts preserve the existing declaration entries and success-only completion forwarding; inspect the final diff for no delivery/CI/reopening edits.
- [Governance inference accidentally trusts executable workflows] → Keep the exact reusable identity/no-local-steps guard and add negative contract cases.
- [Desired declaration is mistaken for actual required checks] → Keep labels advisory and settings explicitly separate; no readiness or CI certification claim is made by this repository change.

## Migration Plan

1. Publish this complete planning-only change as a draft PR and stop for approval.
2. After approval, implement the isolated caller and necessary workflow governance support as the first outcome, run focused contracts, push, and tick it.
3. Implement the preserved expanded protection declaration and runbook explanation as the second outcome, run focused protection/reopening contracts and delivery preflight, push, and tick it. Report immediately without waiting for CI.
4. After merge and separate named authorization, the person may update Actions policy 16059 after a fresh-read preservation check. Do not run that update here.
5. Any develop push-validation and product-CI `edited` repair must be a separate PR. Develop strictness may only be relaxed after that prerequisite lands and is verified and the exact settings change is separately authorized.

Rollback is a normal revert of the caller/inventory/declaration edits, not a settings operation. No live settings are changed by this PR.
