## 1. Bounded metadata drain before worktree transitions

- [x] 1.1 Pause footer and automatic naming metadata admission and invalidate old polling results before applying a worktree control; cover the rebind-triggered refresh, asynchronous context read, and commit/rollback refresh in transition, naming, and poller tests.
- [x] 1.2 Preserve the existing checkout-relative `gh pr view` lookup and REST fallback. Exercise cancellation of a live CLI shim and verify that checkout-bound children exit before detach or declared cleanup.
- [x] 1.3 Refuse a transition whose drain reaches the deadline without exit proof. Hold the same naming child across two completion deadlines; both must retain the attachment and claim, identify the outstanding probe, and report cleanup did not run. Cover successful retry after exit and document the retryable outcome in `docs/features/worktrees.md`.
