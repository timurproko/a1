# worktree-metadata Specification

## Purpose

Keeps the session's background branch and pull-request metadata tied to its verified repository context without holding a task checkout when the session leaves it.

## Requirements

### Requirement: Remote pull-request lookup does not hold a task checkout

A1 SHALL run remote pull-request discovery from a stable directory outside the selected task checkout, addressing the selected repository and exact head explicitly. An unrelated startup directory or the primary checkout's active branch SHALL NOT determine the task's pull request.

#### Scenario: Repository uses a fork or several remotes

- **WHEN** a task branch is published on a fork and its pull request targets an upstream repository
- **THEN** A1 uses the task's configured repository and head information to find the cross-repository pull request, without showing a same-named branch's pull request from another fork

#### Scenario: A lookup fails without a context change

- **WHEN** a transient discovery failure occurs for the same verified checkout and branch
- **THEN** A1 retains the last confirmed pull request for that context and does not carry it to an unrelated checkout or branch

### Requirement: A1 quiesces repository metadata during worktree transitions

Before leaving or replacing an attachment, A1 SHALL stop admitting checkout-bound repository polling and automatic session naming reads, and invalidate stale polling results. Polling SHALL resume only against the committed context or the verified context retained after rollback. Repository cleanup SHALL NOT start while these metadata processes can still hold the old checkout.

#### Scenario: Pi asks to refresh metadata during rebind

- **WHEN** runtime rebinding requests an immediate metadata refresh before the association is committed or rolled back
- **THEN** no new probe uses the old association and no result from an invalidated probe is published

#### Scenario: An old-checkout probe is still running at completion

- **WHEN** a merged-worktree completion starts with an A1 metadata process still using that checkout
- **THEN** A1 waits for that process to exit before releasing the checkout and invoking the declared cleanup command

#### Scenario: Process exit cannot be confirmed by the deadline

- **WHEN** A1 cannot confirm exit of a process that can still hold the old checkout within the bounded drain window
- **THEN** A1 reports a retryable transition failure, identifies the outstanding probe and known PID, retains the previous attachment and claim, and explicitly reports that cleanup did not run for a completion attempt

#### Scenario: Another completion is requested before the same process exits

- **WHEN** a completion was refused and another attempt reaches its deadline while the same process still holds the old checkout
- **THEN** the second attempt also retains the claim and does not invoke cleanup
