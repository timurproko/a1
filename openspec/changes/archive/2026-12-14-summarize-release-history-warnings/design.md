# Design

## Context

See proposal.md for motivation. `collectReleaseChanges` currently calls `options.onWarning` inside each fallback branch, and `createReleaseRuntime` routes that callback to the ordinary release logger. Focused tests in `release-history.test.ts` assert per-commit identities and reasons. The stable-release-preparation spec also explicitly requires those details; its delta changes that contract rather than silently violating it.

## Goals / Non-Goals

**Goals:** Keep warning output constant-sized for a completed history range, accurately count fallback commits, and preserve returned changelog entries and mandatory failures.

**Non-Goals:** Changing the provenance resolver, recovered-PR messages, job-status presentation, GitHub subprocess stderr handling, broken-pipe errors, or the failed Windows validation.

## Decisions

1. Count fallbacks inside `collectReleaseChanges` and invoke the existing warning callback once after successful collection if the count is positive. Aggregating in the logger would require parsing text and could accidentally combine unrelated warnings; counting at the fallback branch is authoritative and simpler.
2. Use a single fixed summary with singular/plural wording: `Warning: 98 commits lack verified PR attribution; using commit links in the changelog.` For one item use `Warning: 1 commit lacks verified PR attribution; using a commit link in the changelog.` No per-commit warning list or reason breakdown is added. Affected items cannot accurately be called PRs because attribution is unverified.
3. Count every fallback, including duplicate PR attribution and unresolved maintenance commits, but never count exact or recovered PR entries. Preserve all fallback entries, SHA URLs, filtering rules, and recovery notifications unchanged.
4. Emit the summary only after successful local history collection. Required local Git failures still throw; a partial range must not be presented as a completed count. Keep sanitized optional-enrichment handling without exposing raw subprocess errors.
5. Update existing warning assertions and add focused zero, one, many, mixed, and repeated-collection cases. Retain all existing provenance and mandatory-failure coverage. Update the README and stable preparation runbook to describe count summaries rather than individual warnings.

## Risks / Trade-offs

- Individual attribution reasons disappear from normal warning output → the editable changelog retains every affected subject and actual SHA link; no claim of verified PR provenance is introduced.
- Aggregation delays the warning until collection finishes → release-state and validation output still follow the completed collection, and no success is claimed if local history fails.
- Changed callback frequency can invalidate tests → update focused callback assertions while retaining returned-entry, API-call, and provenance checks.

## Migration Plan

No data or dependency migration is needed. Ship the script, focused tests, documentation, and spec delta together. Reverting the implementation restores the previous warning presentation without altering release artifacts or publication authority.
