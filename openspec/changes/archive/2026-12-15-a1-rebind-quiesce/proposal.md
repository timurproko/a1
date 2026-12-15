## Why

When A1 leaves a merged task's worktree, rebinding Pi can start a footer PR lookup before the old association is removed. On Windows the GitHub CLI account shim and its child can both pin that checkout, so repository cleanup keeps a slot A1 has just left.

## What Changes

- Pause repository metadata probes across project-context transitions and drain checkout-bound processes before releasing the attachment. If exit cannot be confirmed within a few seconds, retain the attachment, name the outstanding probe, and report that cleanup did not run.
- Keep the existing GitHub CLI lookup and REST fallback, repository-declared cleanup, ownership checks, and Delivery behavior unchanged.

## Capabilities

### New Capabilities

- `worktree-metadata`: Background repository metadata and its interaction with attachment transitions and cleanup.

### Modified Capabilities

None.

## Impact

Pi repository metadata, checkout-bound process tracking, the idle worktree transition, and targeted Windows-compatible regression tests. No new public command, setting, dependency, or Delivery change.
