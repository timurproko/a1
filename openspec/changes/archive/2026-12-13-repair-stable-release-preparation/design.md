# Design

## Context

See proposal.md for motivation. `collectReleaseChanges` in `scripts/release/release-workflow.mjs` walks the selected first-parent range in chronological order and requires the commit-pulls API to return one merged develop PR with exactly that SHA. It runs before a draft is created or refreshed.

Read-only inspection found current history commit `63756195f8b813d6a014836f2e55e1ef6878a25f` referencing PR 873, whose recorded merge commit is `39d736278b229bb8e2f8fd5b7c87d6ea8b4f321b`. The commits have identical tree, parent, author, committer and timestamps. The current commit is unsigned and its message removes five recognized AI co-author lines; other message lines are preserved. Both REST and GraphQL association lookups for the rewritten SHA return no PRs.

`publication-client.mjs` already gives development publication concise status rows, bounded failure summaries, step counters, terminal-resize fallback, color opt-outs and cancellation cleanup. Stable waiting instead invokes `gh run watch` with inherited output. `runRelease` supplies additional validation-start/wait messages and the final draft-edit URL. Nearby coverage is in `release-notes.test.ts`, `release-command.test.ts`, and `publication-client.test.ts`.

No existing main capability covers this release behavior; the new stable-release-preparation capability records the focused boundary. The release runbook remains the maintained operational guide.

## Goals / Non-Goals

**Goals:** recover the observed metadata-only historical rewrite without weakening evidence requirements; use develop's established progress presentation for release; distinguish validation from publication.

**Non-Goals:** redesign develop output, change its numbered preview/source association rules, rewrite Git history, relax workflow/publisher authorization, change release versions/dependencies, suppress required npm repair diagnostics, or perform a live release during implementation.

## Decisions

### Exact association first; bounded historical proof second

Keep the current exact-match path and duplicate-PR guard. An ambiguous exact response still fails. Only when no exact association exists, read the current commit's squash subject and accept one terminal PR reference as a lookup hint. Fetch that PR from the same repository and require it to be merged into develop with a valid recorded merge SHA.

Fetch or read the original and current commit metadata. Require the same tree, author/committer names, emails and timestamps, and equal ordered parents. A differing parent is allowed only when the earlier chronological walk has already established that precise current-to-original parent equivalence. Cache verified mappings and commit records so cascading history rewrites do not require guessing or repeatedly resolving an ancestor. Never accept parent-tree equality as a substitute for ancestry proof.

Compare messages after removing only standalone co-author trailer lines for explicitly recognized AI identities, including lines retained inside a squash message, plus resulting blank-line cleanup. Preserve human/bot attribution and all other substantive message text. Ignore signature metadata for this equivalence test; absence of the old signature is the expected result of a metadata rewrite, not publication authority.

A subject number alone, matching title alone, matching tree alone, arbitrary message normalization, or blindly skipping maintenance commits is insufficient. Missing evidence, a mismatched field, a wrong PR state/base, an unproven parent, duplicate resolution, or ambiguous references stops before release-draft mutation. Report the affected commit and concise reason; emit a short recovery notice on a proven match. Do not copy this fallback into exact current-source authorization in develop publication or GitHub workflows.

### Share observation and presentation without changing develop behavior

Extract or parameterize the existing development observer/presentation boundary rather than creating a second terminal renderer. Preserve develop's exact output and npm verification tail. Stable validation supplies its version and phase and uses the same polling/job pagination, status dots, concise names, step counters, color rules, unchanged-state suppression and terminal geometry protections.

Stable headings and failure summaries name candidate validation, not npm publication. Remove the inherited `gh run watch` screen dumps and redundant stable start/wait narration; show one version/run heading and full-log link, then job progress. The successful stable return still lets `runRelease` print the editable draft URL once with the explicit Edit/Publish release action. Stable failure text must not speculate about npm staging when candidate validation has no publishing authority.

Pass release cancellation through to observation. Interruption/status-read failure retains a truthful unknown-remote-outcome diagnostic and resumable-run guidance; it never cancels the remote workflow, dispatches another run implicitly, or substitutes failure for unknown state. Existing source/version matching and reusable-run selection stay authoritative.

### Preserve operational and type contracts

Update affected `.d.mts` declarations for any new observer inputs. Update README and the release runbook with the historical proof boundary, shared progress format and the difference between validated draft and published release. Shared dependency repair remains unchanged, including necessary npm warnings when repair is actually needed.

## Risks / Trade-offs

- False historical attribution -> require independent commit equivalence and exact repository/base/PR checks; do not broaden unknown identity or message normalization.
- Rewrites cascade into descendants -> carry only already-proven, ordered parent mappings and test a multi-commit chain; reject unknown ancestry.
- Additional GitHub reads -> use a unique explicit PR hint, cache proof records, and avoid unbounded PR searches or status retries on semantic mismatches.
- Develop output drift during sharing -> retain its existing exact-output regression coverage and keep phase-specific success/failure tails outside the shared observer.
- Terminal corruption or noisy logs -> reuse existing geometry, resize, width and non-TTY safeguards; sanitize remotely supplied display text and preserve full-log access.
- A valid draft mistaken for publication -> retain native Publish release as the sole publication action and test final messaging on success, failure and interruption.

## Migration Plan

Deliver two outcomes: historical mapping with focused provenance/command tests, then shared release progress and documentation with existing develop-output regressions. Use deterministic synthetic GitHub services and disposable repositories; use the observed PR 873 metadata shape as a fixture, not a live publication probe. Exercise direct matches, missing/ambiguous/duplicate evidence, allowed attribution cleanup, changed content and human trailers, differing identity/timestamps, ordered parent mismatches and cascading verified parents.

For progress, cover stable new/reused runs, TTY/plain output, step changes, unchanged polls, color/geometry fallback, bounded failures, status-read loss, interruption and the once-only draft URL. Run targeted release-note/command/publication-client tests, scoped typechecking and applicable documentation gates; CI owns broader integration.

Roll back by reverting the implementation change. No tags, release versions, Git history or registry packages need migration, and existing drafts remain subject to the same source/version checks.
