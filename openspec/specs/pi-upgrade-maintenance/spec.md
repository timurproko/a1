# pi-upgrade-maintenance Specification

## Purpose

Defines A1's recorded Pi dependency identity and the reviewable upgrade proposals that expose compatibility work without depending on retired presentation contracts.

## Requirements

### Requirement: A1 records its pinned Pi identity

A1 SHALL pin its Pi coding-agent and TUI packages at version `1.10.0`, corresponding to upstream commit `23b38e60d3506a7fefc2b31db65e680f4d7a8350`. An upgrade proposal SHALL update the recorded identity and retain this requirement's scenarios without asserting that unresolved compatibility work has passed.

#### Scenario: Maintained dependency baseline

- **WHEN** the current A1 dependency identity is inspected
- **THEN** both pinned Pi packages and the recorded upstream commit match the maintained identity

#### Scenario: New Pi candidate

- **WHEN** an upgrade proposal selects a newer Pi version and resolves its upstream commit
- **THEN** its change contains the candidate version and commit in the identity requirement and retains the existing scenarios

### Requirement: Pi upgrade drafts survive recorded compatibility failures

A selected Pi upgrade with a resolved upstream identity SHALL produce complete draft planning artifacts and a sync report even when compatibility gates fail or vendored copies contain merge conflicts. Scaffold generation SHALL use the maintained Pi upgrade capability rather than a retired presentation spec. Existing proposal planning files SHALL remain unchanged on refresh.

#### Scenario: Deleted presentation spec

- **WHEN** a newer Pi candidate is proposed and the retired owned-pi-ui-foundation spec is absent
- **THEN** the proposal produces its scaffold, draft body, and sync report using the maintained Pi upgrade capability

#### Scenario: Failed and blocked gates

- **WHEN** a candidate has compile failures and vendored merge conflicts
- **THEN** its draft outcomes remain unchecked and its sync report retains failed and blocked verdicts with review items

#### Scenario: Existing reviewer scaffold

- **WHEN** a proposal already has planning files and its derived results are refreshed
- **THEN** those planning files are preserved and the new sync report describes the current results
