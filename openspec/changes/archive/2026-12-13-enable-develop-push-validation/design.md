# Design

## Context

See `proposal.md` for the motivation. Inspection at `develop@901b398d1254566ef089f834c03c8120869d1182` found:

- `.github/workflows/ci.yml` subscribes only to PR lifecycle events and manual dispatch. The aggregate uses the required name only for PRs.
- Shared `delivery base-health` reads the exact default-branch SHA, finds push runs on that branch, and requires one current job with the configured product-gate name. An old green, PR merge ref, skipped aggregate, or manual diagnostic does not qualify.
- Readiness already permits non-PR events without requiring delivery metadata. The PR-only Full regression selection and verification steps are explicitly event-guarded.
- Selection already binds the head to PR head or `github.sha`, and the base to PR base or `github.event.before`. Non-PR events already pass `--manual-no-comparison`, which conservatively selects all coarse critical floors and PR-cadence integration owners while retaining declared exemptions and impact-aware rendering/direct-impact selection.
- The current concurrency key uses PR number or ref, so push and manual runs on `refs/heads/develop` would cancel one another if the trigger alone were added.
- `config/github-repository-governance.json` declares the reviewed workflow inventory. None of the current main specs owns development validation event behavior.

## Goals / Non-Goals

**Goals:**

- Obtain actual post-merge exact-head product-gate evidence using existing validation, rather than relabel a manual or PR result.
- Keep event identity, selected source, owner outcomes, and aggregate evidence aligned.
- Keep manual diagnostics from cancelling default-head validation.

**Non-Goals:**

- No changes to shared delivery tooling, repository permissions/settings/protection, product runtime, dependency pins, owner cadences, test assertions, budgets, or timeouts.
- No complete regression on every push, new publication authority, historical evidence backfill, or additional release gate.
- No change to PR draft/finalization handling, trusted-base Full regression policy, or special release-reopening PR validation.

## Decisions

### Reuse the ordinary workflow on develop pushes

Add a branch-limited `push` subscription without path filters. PR subscriptions and dispatch inputs remain unchanged. Push readiness uses the existing non-PR route; selected checks execute on the immutable pushed SHA, not a later checkout of the moving branch.

Use the existing push-before/base and pushed-head arguments unchanged. For ordinary fast-forward and multi-commit pushes the selector's merge base is the before SHA, covering the whole pushed span. Keep conservative non-PR selection rather than introduce another ownership policy. Documentation-only and version-only exemptions, rendering tiers, direct-impact owners, and explicit exhaustive deferrals retain their existing meaning. Missing or invalid explicit comparison history must fail selection rather than manufacture a successful result.

**Alternatives:** A separate workflow would duplicate validation and invite drift. PR evidence, scheduled runs, and manual dispatch do not meet the exact-head push-event contract. Impact-only push ownership would be a separate coverage/performance decision and is unnecessary for this repair.

### Publish the existing required aggregate for both PR and push

Extend the aggregate name condition to recognize PR or push; dispatch keeps `Development validation diagnostic`. Preserve its `always()` condition, readiness requirement, selected-head checks, exact owner outcomes, and explicit skip validation. PR-only Full regression jobs remain unscheduled on push, and their PR-only aggregate steps remain guarded; they must not prevent the ordinary push aggregate from executing.

A successful aggregate certifies its declared bounded selection, not deferred exhaustive owners or stable candidate validation. A failed or cancelled selected lane must still block success; a skipped aggregate is not health evidence.

**Alternatives:** Renaming all non-PR aggregates would blur diagnostic versus push authority. Changing the shared health reader to accept PR/manual results would hide the gap rather than test integration.

### Isolate concurrency by event

Include event name alongside the existing PR-number-or-ref identity. Retain `cancel-in-progress: true`: newer PR events can supersede prior PR work, and newer develop pushes can supersede old push work, but dispatch cannot supersede push. This is isolation, not a new job retry mechanism.

**Alternative:** Disabling cancellation would preserve obsolete push jobs but retain cross-event interference through the pending queue and spend runners on superseded heads.

### Keep the reviewed inventory and operational explanation accurate

Add `push` to the Development validation trigger inventory without changing permissions or authority entries. Document post-merge bounded validation, exact-head health observation, dispatch isolation, and the unchanged complete-regression/publication boundaries in `docs/validation.md` and `docs/ci-release-runbook.md`. Do not add repository-specific delivery instructions.

### Regression coverage and implementation outcomes

One implementation outcome delivers workflow routing, concurrency isolation, the inventory update, operational documentation, and targeted regression contracts. Add `test/repository-governance/development-validation-events.test.ts` for parsed trigger/name/concurrency and event/source wiring. Extend nearby readiness, impact-selection, or aggregate tests only where needed for executable behavior coverage. Cover:

- Develop-only unfiltered push subscription; unchanged PR lifecycle and dispatch diagnostic routes.
- Required name for PR/push versus diagnostic dispatch; event-isolated concurrency with same-event cancellation retained.
- Push readiness without PR metadata; unchanged draft and finalized-head PR behavior.
- Exact pushed head and before-SHA comparison, including the complete multi-commit span; conservative non-PR owners, retained exemptions, and refusal of unavailable explicit history.
- Push aggregate execution despite skipped PR-only Full regression jobs; rejection of stale heads and missing, failed, cancelled, or unexpectedly skipped selected outcomes.
- The reviewed inventory remains consistent, and PR-native trusted-base Full regression and exact-source release contracts remain unchanged.

Run only the changed/relevant Vitest files and the applicable changed-file documentation/governance checks. Existing `development-validation-readiness.test.ts`, `validation-impact.test.ts`, `development-validation-required.test.ts`, `modular-validation-aggregate.test.ts`, `pr-full-regression.test.ts`, `github-repository-governance.test.ts`, and `release-approval.test.ts` provide adjacent boundaries; select relevant files rather than a directory-wide suite.

All tracked OpenSpec tasks describe pre-merge work, including documentation and its focused governance checks. A live successful default-head push run cannot be claimed during implementation; it is a post-merge observation, not a local fixture or pre-merge completion requirement.

## Risks / Trade-offs

- [Extra post-merge runner work] → Reuse the bounded matrix and existing exemptions; retain cancellation of superseded push heads. Do not silently broaden to complete regression or promise a hosted runtime.
- [A later push supersedes a passing head] → Health is exact-head and can be pending or missing until the latest run is observed; no older green is reused.
- [GitHub suppresses an event or runners/API evidence are unavailable] → Report missing/unknown honestly. Do not grant new write permissions, dispatch substitute evidence, or alter platform recursion safeguards.
- [Workflow wiring tests cannot prove hosted execution] → Require actual post-merge push/run/job identity before reporting that default-head health is passing.
- [Explicit comparison history unavailable] → Preserve selection failure and non-successful aggregate rather than guessing a narrower diff.

## Migration Plan

The workflow and inventory take effect when the implementation lands on `develop`. No manual release, publication, setting change, or diagnostic dispatch is needed. After merge, inspect the merge SHA's Development validation run: event `push`, branch `develop`, exact head, and an executed required aggregate. Read base-health once at the observation point and report its real passing/failing/pending/missing/unknown result. Success applies only to the observed head; an advancing branch needs its own evidence.

Rollback removes the push subscription, restores aggregate naming/concurrency and the inventory/docs through an ordinary change. That intentionally restores missing post-merge evidence; never backfill a green claim from PR or manual runs.
