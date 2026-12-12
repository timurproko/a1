## MODIFIED Requirements

### Requirement: A1 records its pinned Pi identity

A1 SHALL pin its Pi coding-agent and TUI packages at version `1.10.0`, corresponding to upstream commit `23b38e60d3506a7fefc2b31db65e680f4d7a8350`. An upgrade proposal SHALL update the recorded identity and retain this requirement's scenarios without asserting that unresolved compatibility work has passed.

#### Scenario: Maintained dependency baseline

- **WHEN** the current A1 dependency identity is inspected
- **THEN** both pinned Pi packages and the recorded upstream commit match the maintained identity

#### Scenario: New Pi candidate

- **WHEN** an upgrade proposal selects a newer Pi version and resolves its upstream commit
- **THEN** its change contains the candidate version and commit in the identity requirement and retains the existing scenarios
