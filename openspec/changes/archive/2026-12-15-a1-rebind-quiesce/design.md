## Context

`prepareContext` replaces Pi before the lifecycle code updates the association and releases the old claim. `bindSession` requests an immediate metadata refresh, and the completion settler dispatches cleanup after control returns. An aborted `execFile` callback is not a process-exit acknowledgement; on Windows killing the GitHub CLI account shim does not establish that its real CLI child exited.

## Goals / Non-Goals

- Stop checkout-bound metadata probes from outliving the transition that releases their checkout.
- Preserve the existing `gh pr view` lookup, checkout selection, and REST fallback. Preserve the existing attachment and claim transaction and the repository's cleanup authority. Do not retry Delivery cleanup, kill unrelated processes, or change Treehouse.

## Decisions

1. **Pause at the idle host's transition boundary.** After the queued-input/idle check and before applying the control, stop admissions and invalidate polling results. Coalesce timer and bind-triggered refreshes. Recheck admission after asynchronous context resolution and before starting another checkout-bound phase. Resume against the committed or successfully restored context.
2. **Prove exit, not cancellation.** A session-scoped gate covers footer polling and the Git observation used by automatic session naming, not name generation. Keep the existing lookup command and cwd. For an admitted `gh` or Git read, let the launcher finish naturally so a timeout or abort does not kill a waiting shim and orphan its child in the checkout. Logical cancellation drops results promptly; the exit fence remains until process close, including across consecutive drain attempts.
3. **Fail closed within a bounded window.** Give each drain three seconds. If it expires, the worktree-context result identifies the outstanding probe and known PID and says that cleanup did not run for completion. Fail before changing the association, claim or completion receipt.

## Risks / Trade-offs

- A stall longer than the drain window requires the user to retry after the child exits. This avoids releasing the claim and invoking cleanup without proof.
- Independent processes may still hold the old checkout. The repository cleanup command's safeguards and report remain authoritative.

## Migration Plan

No state migration or rollout step. Existing declarations, requests, claims, settings, and command syntax are unchanged.
