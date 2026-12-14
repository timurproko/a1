# Tasks

## 1. Historical attribution falls back to visible commit entries

- [x] 1.1 Extend release-change declarations and collection to retain exact/verified PR enrichment but use local-subject/full-SHA entries and sanitized warnings for unavailable, malformed, missing, ambiguous, duplicated, or unproven attribution; cover each boundary in release-history tests without weakening equivalence proof.
- [x] 1.2 Render explicit commit entries with safe bounded single-line subjects, real SHA links, deterministic ordering, and no fallback housekeeping omission; cover mixed entries, escaping, long/control-character subjects, and unchanged verified-PR filtering in release-notes tests.
- [x] 1.3 Update README publication guidance and the release runbook to describe warned commit fallbacks and unchanged publication safeguards; check the documented behavior against the collector and renderer tests.

## 2. Draft preparation continues without weakening release gates

- [ ] 2.1 Replace the old missing-history refusal integration cases with new-draft and stale-draft-refresh cases that use real local Git fallback subjects and unavailable GitHub attribution, retain notes, and reach exact-source candidate validation.
- [ ] 2.2 Cover unavailable mandatory release-state reads, independent source/version/tag/registry blockers, and candidate-validation failure after fallback in focused release-command cases, retaining edit-link ordering and native publication requirements.
- [ ] 2.3 Run the touched release-history, release-notes, and release-command suites and declaration typecheck, record results and any known gaps, and reconcile the delivered behavior with the delta spec.
