# Tasks

## 1. Historical release evidence becomes compact bounded and quiet

- [ ] 1.1 Add historical commit metadata projection before subprocess buffering and a dedicated quiet history runner with a 30-second timeout and 16 MiB output cap; assertions retain all proof fields and leave mandatory runtime boundaries unchanged.
- [ ] 1.2 Add focused regressions for a patch-heavy response above 1 MiB using actual projection semantics, bounded captured-output options, timeout/overflow/raw-error fallback, and unchanged provenance refusals, recovery messages, and count summaries.
- [ ] 1.3 Update the stable release runbook to describe compact optional evidence and summarized failures; retain the existing mandatory source, registry, validation, and human publication instructions.
- [ ] 1.4 Run focused Vitest coverage for release history, its runtime boundary, release commands, and publication-client behavior plus changed-documentation and pinned strict OpenSpec checks; record results without rerunning publication or broad integration suites.
