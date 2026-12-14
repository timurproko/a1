# Design

## Context

See proposal.md for motivation. `collectReleaseChanges` walks the authoritative baseline-to-source first-parent range in order. It currently requires exactly one exact merged PR association or successful `createReleaseHistoryResolver` equivalence proof; any refusal escapes and stops preparation before draft mutation. The screenshot's failing commit is `f800857d5c521b58a000cc7c39911129d763a847` (subject referencing PR 878). The diagnostic hides which historical API read failed; a later read can succeed, so the incident alone does not establish permanent loss of the original object.

`renderReleaseNoteDraft` accepts only numeric PR identities, sorts by number, rejects duplicates, filters maintenance, and renders PR links. It therefore needs an explicit commit-entry shape rather than an invented PR number. `prepareDraftRelease` already separates changelog collection from required release-state reads and candidate validation. The existing stable-release-preparation spec explicitly requires failure on unresolved history and must change with the implementation.

## Goals / Non-Goals

**Goals:**
- Ensure optional GitHub history enrichment cannot veto a release whose required source and publication checks succeed.
- Preserve a visible, safe entry for every unresolved commit without asserting a PR association not proven by evidence.
- Keep exact and verified-rewrite enrichment working, including previously proven parent equivalence.

**Non-Goals:**
- Removing release validation, changing the baseline range, authorizing publication from commit subjects, changing publisher workflows or permissions, or publishing a release during development.
- Replacing the complete note format or changing filtering for verified PR entries.

## Decisions

### Explicit fallback data rather than fabricated PR identity

Preserve the existing PR entry shape and add a distinct commit variant identified by full SHA, subject/title, and a commit URL constructed from the already validated repository identity. Update `.d.mts` declarations consistently. The renderer must reject contradictory or malformed variants and duplicate commit identities. Keep existing PR-number sorting for PR entries and retain deterministic first-parent fallback ordering without comparing nonexistent PR numbers. No fallback is deduplicated by a subject's PR-number hint.

Alternative rejected: using zero, negative, or guessed PR numbers. Those values conflate unverified hints with identity and break existing rendering contracts.

### Catch optional attribution failures only

Within collection, attempt exact association first and optional verified historical recovery second. Catch failed/malformed association reads, absent/ambiguous matches, failed recovery, invalid PR identity, and a PR identity already used by an earlier commit. Emit one bounded warning for the affected SHA with a sanitized reason, then obtain its subject from the local Git object and emit a commit entry. Do not copy raw CLI stderr, response bodies, or credentials into warnings. Local Git failures and invalid range/repository identity remain errors, because the required source history itself cannot then be read.

Keep historical equivalence strict and cache only successfully proven mappings. A fallback never establishes equivalence for a descendant. Recovery can continue for later commits, but a failed proof cannot contaminate the mapping. Do not introduce retries or make a second successful GitHub call a prerequisite for fallback.

Alternative rejected: suppressing the error and dropping the commit, or trusting a `(#number)` subject alone. Both produce misleading notes.

### Safe fallback rendering with no silent housekeeping filter

Render each commit fallback with escaped, bounded single-line subject text and a short-SHA label linked to the full repository commit URL. Normalize control characters and whitespace; truncate only subject display text, never the identity/link, using the existing title bound. Use the existing categories when the subject identifies one; unknown subjects belong under Changed. Always retain unresolved maintenance entries, even though verified PR housekeeping remains filtered. A subject PR hint is ordinary escaped text, not an asserted verified association.

### Keep authority outside the optional boundary

Do not catch or downgrade required release listing, published-baseline/tag resolution, npm checks, source freshness, version consistency, draft writes, validation dispatch, or validation results. No changes are needed to the publisher, native Publish release authorization, artifact integrity checks, or develop-preview source authorization.

## Risks / Trade-offs

- [Release notes can be less polished or include maintenance] -> Keep fallbacks explicit and editable in the normal draft; never present missing enrichment as successful PR verification.
- [A broad catch could hide an actual release-state failure] -> Limit fallback to per-commit attribution, with integration cases proving mandatory reads and candidate validation still block independently.
- [Historical API outages can cause many warnings] -> Use one concise sanitized warning per affected commit, no retries, and no raw subprocess errors.
- [An unresolved parent prevents later rewrite proof] -> Continue using commit fallbacks; do not weaken parent-equivalence verification to recover prettier links.

## Migration Plan

Land the behavior and updated spec through the existing change. No data migration or external configuration changes are required. The maintainer reruns `npm run release -- minor` from clean current develop after the fix is merged. Existing same-source editable drafts retain their normal reuse behavior. Rollback restores the previous hard blocker without modifying any published release or immutable tag.

## Focused validation

- Release-history cases: exact and verified rewritten associations, missing PR hint, ambiguous/malformed associations, unavailable APIs/commit evidence, all equivalence mismatches, and duplicate PR attribution produce the correct PR or warned commit entry.
- Release-note cases: mixed identities, stable ordering, visible fallback maintenance, escaped/control/long subjects, proper SHA links, and unchanged verified-PR filtering/breaking categories.
- Release-command cases: missing history permits both new draft creation and stale-draft refresh and still reaches candidate validation; independent source/version/tag/registry/mandatory-read failures and failed candidate validation retain their blockers and edit-link ordering.
- Run only these touched suites and the relevant declaration typecheck; the complete suite remains in existing CI.
