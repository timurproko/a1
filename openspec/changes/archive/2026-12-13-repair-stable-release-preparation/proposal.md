# Proposal

## Why

Stable release preparation currently stops at a historical commit whose rewritten SHA no longer has GitHub's original merged-PR association, although its content is unchanged. Release validation also uses GitHub's verbose watch output instead of the concise progress already used by `npm run develop`.

## What Changes

- Retain exact merged-PR matching first, with a narrowly verified recovery path for historical commits changed only by removal of recognized AI co-author trailers and commit signatures.
- Require corroborating GitHub PR metadata, commit tree, ordered parent identity or already-proven parent equivalence, author/committer identities and timestamps, and normalized message equality; reject unproven, ambiguous, or duplicate matches rather than skipping history.
- Make stable candidate validation reuse develop's existing progress presentation: run/version header, full-log link, status dots, job names, and step counters, with safe terminal and plain-output behavior.
- Keep develop output unchanged. Stable success still points to the editable draft and explains that native Publish release is required; failures and interrupted observation remain truthful and actionable.

## Capabilities

### New Capabilities

- `stable-release-preparation`: verified changelog history recovery and develop-consistent candidate-validation reporting without granting publication authority.

### Modified Capabilities

None.

## Impact

- `scripts/release/release-workflow.mjs`, a focused history-verification helper if needed, `publication-client.mjs`, and their declaration files.
- Focused release-note, command, and publication-client tests, plus README and release runbook updates.
- No dependency/version changes, history rewrites, development-output redesign, live publication, or changes to publisher authorization and exact current-source checks.
