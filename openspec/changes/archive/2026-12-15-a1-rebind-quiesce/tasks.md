## 1. Stable, exact pull-request discovery

- [x] 1.1 Resolve the base repository and published head from the task checkout and run the remote lookup outside it; cover same-repository, multi-remote, fork, branch alias, unrelated startup, and same-named foreign-head cases in repository PR tests.
- [x] 1.2 Preserve a known PR after an inconclusive refresh, but clear it on a verified absence or context change; cover CLI/REST fallback, transient failure, and context change in PR and repository metadata tests.

## 2. Bounded metadata drain before worktree transitions

- [x] 2.1 Pause footer and automatic naming metadata admission and invalidate old polling results before applying a worktree control; cover the rebind-triggered refresh, asynchronous context read, and commit/rollback refresh in transition, naming, and poller tests.
- [x] 2.2 Observe old-checkout process exit before releasing the checkout; exercise detach and completion with a disposable child and assert declared cleanup sees no old-checkout probe. Include a shim-style child fixture for the stable PR cwd.
- [x] 2.3 Refuse a transition whose drain reaches the deadline without exit proof. Hold the same naming child across two completion deadlines; both must retain the attachment and claim, identify the outstanding probe, and report cleanup did not run. Cover successful retry after exit and document the retryable outcome in `docs/features/worktrees.md`.
