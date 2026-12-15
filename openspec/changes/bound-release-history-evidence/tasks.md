# Tasks

## 1. Historical release evidence becomes compact bounded and quiet

- [x] 1.1 Add historical commit metadata projection before subprocess buffering and a dedicated quiet history runner with a 30-second timeout and 16 MiB output cap; assertions retain all proof fields and leave mandatory runtime boundaries unchanged.
- [x] 1.2 Add focused regressions for a patch-heavy response above 1 MiB using actual projection semantics, bounded captured-output options, timeout/overflow/raw-error fallback, and unchanged provenance refusals, recovery messages, and count summaries.
- [x] 1.3 Update the stable release runbook to describe compact optional evidence and summarized failures; retain the existing mandatory source, registry, validation, and human publication instructions.
- [x] 1.4 Run focused Vitest coverage for release history, its runtime boundary, release commands, and publication-client behavior plus changed-documentation and pinned strict OpenSpec checks; record results without rerunning publication or broad integration suites.

## Verification

- `npx vitest run test/repository-governance/release-history.test.ts test/repository-governance/release-history-runtime.test.ts test/repository-governance/release-command.test.ts test/repository-governance/publication-client.test.ts`: all 302 tests passed on Windows Node 24, including the final type-preserving projection.
- The real local GitHub CLI regression rejects an unprojected 2 MiB response at a 1 MiB buffer, accepts compact verification metadata at that same bound, and preserves malformed parent objects for refusal. No GitHub network or production credentials are used.
- `npx tsgo --ignoreConfig --noEmit --strict --noUncheckedIndexedAccess --exactOptionalPropertyTypes --noUnusedLocals --noUnusedParameters --skipLibCheck --module NodeNext --target ES2024 --types node,vitest/globals test/repository-governance/release-history-runtime.test.ts test/repository-governance/release-history.test.ts`: passed.
- `npm run check:code-documentation:changed`: passed.
- `delivery openspec validate bound-release-history-evidence --type change --strict --no-interactive`: passed.
- `git diff --check`: passed.
- No known in-scope gaps. The independent Windows candidate color/reporter failures remain separate work and are not bypassed. No release preparation, publication, workflow rerun, or broad local suite was performed.
