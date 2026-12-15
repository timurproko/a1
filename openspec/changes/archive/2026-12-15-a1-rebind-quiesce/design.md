## Context

`prepareContext` replaces Pi before the lifecycle code updates the association and releases the old claim. `bindSession` resets the repository poller and requests a fresh read, and the completion settler dispatches cleanup after control returns. An aborted `execFile` callback is not a process-exit acknowledgement; on Windows, even exit of the GitHub CLI account shim does not establish that its real CLI child exited.

## Goals / Non-Goals

- Keep remote subprocesses out of releasable task checkouts; handle the smaller set of checkout-bound Git reads without racing cleanup.
- Preserve the existing transition/claim transaction, the verified cleanup cwd, and the cleanup tool's authority. Do not retry Delivery cleanup, kill unrelated processes, or change Treehouse.

## Decisions

1. **Resolve in the task context; query from the primary.** Carry the verified repository root from the attachment reader. Resolve the GitHub base repository and branch's published head (including remote branch aliases) using the selected checkout's Git and GitHub remote configuration, not the primary branch or the startup directory. Honor explicit base-repository selection and branch tracking/push-remote information before using unambiguous defaults. Query for the explicit base repo and owner-qualified head, and verify returned base, head repo/ref, and open/merged state. Keep CLI authentication and the bounded REST fallback; do not broaden ambiguous matches or fall back to `gh` running in the task checkout. For an unattached session, use its own repository if discoverable and a stable cwd outside any linked task checkout. Skip remote discovery when a safe cwd or remote identity cannot be established. This avoids having to enumerate or terminate a platform-specific shim's descendants.
2. **Pause at the idle host's transition boundary.** After the queued-input/idle check and before applying the control, stop admissions and invalidate the poll generation. Coalesce timer and bind-triggered refreshes. Recheck admission after asynchronous context resolution and before starting another checkout-bound phase. Keep polling paused through association commit, or through rollback and runtime restoration; a failed restoration does not authorize polling a mismatched context. Resume with one refresh of the surviving context. Normal session binding continues to use its existing generation checks.
3. **Prove exit, not cancellation.** A session-scoped gate covers footer polling and the Git observation used by automatic session naming (not name generation). Track child close separately from the result promise, including across consecutive drain attempts, so an abort rejection cannot be mistaken for exit. Remote work isolated from the checkout cannot hold it; discard its late results without waiting out network latency. Give each drain one three-second budget. On timeout, identify the outstanding probe and known PID in the worktree-context result and say explicitly that cleanup did not run for completion. Fail before changing the association, claim or completion receipt.
4. **Distinguish no matching PR from inability to check.** A verified result can update or clear metadata; transport, command, or configuration failure cannot erase a previously confirmed PR for the same checkout and branch. Never reuse that identity for a different verified checkout, branch, or known remote target.

## Risks / Trade-offs

- An unusual remote configuration may not identify a unique PR. Keep verified metadata on an inconclusive refresh and avoid displaying a guess.
- The bounded drain can refuse a transition if a checkout-bound process stalls. That is preferable to releasing the claim and invoking cleanup without proof; the user can retry after it exits.
- Independent processes may still hold the old checkout. The repository cleanup command's safeguards and report remain authoritative.

## Migration Plan

No state migration or rollout step. Existing declarations, requests, claims, settings, and command syntax are unchanged.
