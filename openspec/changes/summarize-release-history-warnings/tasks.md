# Tasks

## 1. Release history warnings become one accurate count summary

- [ ] 1.1 Aggregate fallback commits in `collectReleaseChanges` and emit one singular/plural warning only after successful collection; focused assertions show one callback for positive counts and none for zero.
- [ ] 1.2 Update existing release-history warning expectations and add zero, single, many, mixed-reason, mixed-provenance, repeated-call, and local-failure coverage; retain entry identity, duplicate attribution, sanitized output, and recovery checks.
- [ ] 1.3 Update README publication guidance and the stable preparation runbook to describe counted commit-link fallbacks without changing validation or human publication instructions.
- [ ] 1.4 Run `npx vitest run test/repository-governance/release-history.test.ts test/repository-governance/release-notes.test.ts test/repository-governance/release-command.test.ts` and `delivery openspec validate summarize-release-history-warnings --type change --strict --no-interactive`; record results and any remaining gaps.
