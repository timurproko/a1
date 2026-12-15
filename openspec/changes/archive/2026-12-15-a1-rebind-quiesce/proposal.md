## Why

When A1 leaves a merged task's worktree, rebinding Pi can start a footer PR lookup before the old association is removed. On Windows the GitHub CLI account shim and its child can both pin that checkout, so repository cleanup keeps a slot A1 has just left.

## What Changes

- Run remote PR discovery outside the task checkout using explicitly resolved repository and head identities. Keep the last confirmed PR on a transient lookup failure for the same checkout and branch.
- Pause repository metadata probes across project-context transitions and drain old-checkout work before releasing the attachment. If exit cannot be confirmed within a few seconds, retain the attachment and report that the transition can be retried; do not dispatch cleanup.
- Keep repository-declared cleanup, ownership checks, and Delivery behavior unchanged.

## Capabilities

### New Capabilities

- `worktree-metadata`: Background repository metadata and its interaction with attachment transitions and cleanup.

### Modified Capabilities

None.

## Impact

Pi repository metadata, GitHub PR discovery, the idle worktree transition, and targeted Windows-compatible regression tests. No new public command, setting, dependency, or Delivery change.
