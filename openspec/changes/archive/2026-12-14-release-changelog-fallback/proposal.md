# Proposal

## Why

Stable release preparation currently refuses to create a draft when an old changelog commit cannot be attributed to exactly one merged GitHub pull request. Historical release-note enrichment is not publication authorization, and an unavailable association should not prevent releasing a validated current source.

## What Changes

- Prefer exact merged pull-request associations and retain independently verified historical recovery as optional enrichment.
- When association evidence is missing, unavailable, malformed, ambiguous, duplicated, or fails equivalence checks, include a commit-subject entry linked by its actual SHA and emit a concise warning instead of blocking preparation.
- Always retain fallback entries, including maintenance commits, so unresolved history is never silently filtered out or presented as a verified pull request.
- Preserve authoritative source and published-baseline selection, version/tag/registry checks, exact-source candidate validation, validated-artifact publication, and native human Publish release authorization.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `stable-release-preparation`: Make historical pull-request attribution best-effort while retaining strict verification of any recovered PR identity and all publication safeguards.

## Impact

- `scripts/release/release-workflow.mjs` and its declarations: collect commit fallbacks and warning diagnostics without weakening source selection.
- `scripts/release/release-history.mjs`: preserve strict historical equivalence verification without treating its refusal as a release veto at the collection boundary.
- `scripts/release/release-notes.mjs` and its declarations: accept and safely render explicit commit entries alongside existing PR entries.
- Focused release-history, release-notes, and release-command tests, plus README publication guidance and `docs/ci-release-runbook.md`.
- No dependency, GitHub permission, repository configuration, npm publisher, workflow authority, or live publication changes.
