# worktree-metadata Specification

## Purpose

Keeps the session's background branch and pull-request metadata tied to its verified repository context without holding a task checkout when the session leaves it.

## Requirements

### Requirement: A1 quiesces repository metadata during worktree transitions

Before leaving or replacing an attachment, A1 SHALL stop admitting checkout-bound repository polling and automatic session naming reads, and invalidate stale polling results. Polling SHALL resume only against the committed context or the verified context retained after rollback. Repository cleanup SHALL NOT start while these metadata processes can still hold the old checkout.

#### Scenario: Pi asks to refresh metadata during rebind

- **WHEN** runtime rebinding requests an immediate metadata refresh before the association is committed or rolled back
- **THEN** no new probe uses the old association and no result from an invalidated probe is published

#### Scenario: An old-checkout probe is still running at completion

- **WHEN** a merged-worktree completion starts with an A1 metadata process still using that checkout
- **THEN** A1 waits for that process to exit before releasing the checkout and invoking the declared cleanup command

#### Scenario: A checkout-relative PR lookup is cancelled

- **WHEN** a transition cancels a footer lookup running the existing GitHub CLI command in the selected checkout
- **THEN** A1 ignores its result and still waits for the admitted launcher to finish rather than treating cancellation as proof of exit

#### Scenario: Process exit cannot be confirmed by the deadline

- **WHEN** A1 cannot confirm exit of a process that can still hold the old checkout within the bounded drain window
- **THEN** A1 reports a retryable transition failure, identifies the outstanding probe and known PID, retains the previous attachment and claim, and explicitly reports that cleanup did not run for a completion attempt

#### Scenario: Another completion is requested before the same process exits

- **WHEN** a completion was refused and another attempt reaches its deadline while the same process still holds the old checkout
- **THEN** the second attempt also retains the claim and does not invoke cleanup
