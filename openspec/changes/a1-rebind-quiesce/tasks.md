## 1. Stable, exact pull-request discovery

- [x] 1.1 Resolve the base repository and published head from the task checkout and run the remote lookup outside it; cover same-repository, multi-remote, fork, branch alias, unrelated startup, and same-named foreign-head cases in repository PR tests.
- [x] 1.2 Preserve a known PR after an inconclusive refresh, but clear it on a verified absence or context change; cover CLI/REST fallback, transient failure, and context change in PR and repository metadata tests.

## 2. Bounded metadata drain before worktree transitions

- [ ] 2.1 Pause metadata admission and invalidate old results before applying a worktree control; cover the rebind-triggered refresh, asynchronous context read, and commit/rollback refresh in transition and poller tests.
- [ ] 2.2 Observe old-checkout process exit before releasing the checkout; exercise detach and completion with a disposable child and assert the declared cleanup seam sees no old-checkout probe. Include a shim-style child fixture for the stable PR cwd.
- [ ] 2.3 Refuse a transition whose drain reaches the deadline without exit proof; cover bounded completion, unchanged attachment/claim, no cleanup dispatch, and retry after exit. Document the retryable outcome in `docs/features/worktrees.md`.
