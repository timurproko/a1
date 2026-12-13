# Development Validation Spec Delta

## Purpose

Defines event-specific development validation so integrated default-branch commits receive exact-head product-gate evidence without conflating pull-request checks, manual diagnostics, or publication authorization.

## ADDED Requirements

### Requirement: Develop pushes receive exact integrated-head validation

Development validation SHALL subscribe to pushes on `develop` without path filters or enabling other branch/tag push runs. Push runs SHALL validate the immutable pushed commit, compare the complete before-to-head span, and execute `Development validation required` using the existing conservative non-PR selection and explicit documentation-only/version-only exemptions.

#### Scenario: Integrated code commit
- **WHEN** a code-changing push lands on `develop`
- **THEN** Development validation selects and executes the existing bounded lanes against that pushed SHA and publishes the required aggregate for that SHA
- **AND** exhaustive owners remain explicitly deferred rather than reported as passing

#### Scenario: Multi-commit push
- **WHEN** one push advances `develop` by several commits
- **THEN** impact selection includes the whole before-to-pushed-head span rather than only the last commit or an empty comparison against the updated branch

#### Scenario: Declared exemption
- **WHEN** the complete push comparison qualifies for an existing documentation-only or version-only exemption
- **THEN** the aggregate checks that exact-head exemption and its required outcomes without claiming deferred product suites ran

#### Scenario: Unsupported push target
- **WHEN** a push targets another branch or a tag
- **THEN** that push does not invoke Development validation

### Requirement: Push success requires actual current selected outcomes

The push aggregate SHALL verify the selected head and all required selected outcomes using the existing evidence rules. Stale, unavailable, failed, cancelled, or unexpectedly skipped selected evidence SHALL not produce success. PR-only Full regression selection and verification SHALL remain PR-only and SHALL not prevent the ordinary push aggregate from executing.

#### Scenario: Successful bounded validation
- **WHEN** the pushed head matches the selection and every selected requirement succeeds
- **THEN** the required aggregate executes successfully despite PR-only jobs being unselected

#### Scenario: Missing or non-successful selected work
- **WHEN** a selected lane is missing, failed, cancelled, or unexpectedly skipped
- **THEN** the executed aggregate fails instead of certifying the pushed head

#### Scenario: Wrong source or unavailable comparison
- **WHEN** selected evidence names another head or the explicit before-commit history is unavailable
- **THEN** selection or aggregation fails rather than manufacturing successful evidence

### Requirement: Manual diagnostics cannot replace or cancel push validation

Manual Development validation SHALL retain its diagnostic aggregate and existing published-pair diagnostic option. Concurrency SHALL distinguish event types so dispatch cannot cancel or displace push validation. Newer runs within the same event and branch-or-PR identity SHALL retain existing cancellation behavior.

#### Scenario: Dispatch alongside a develop push
- **WHEN** a maintainer starts a manual diagnostic on `develop` while push validation is running
- **THEN** the diagnostic uses a different concurrency group and the diagnostic aggregate name without replacing push-gate evidence

#### Scenario: Superseded push head
- **WHEN** a newer push arrives on `develop` before the prior push run completes
- **THEN** the older push run can be cancelled and the newer exact head receives its own validation

### Requirement: Existing PR and publication authority remains separate

Pull-request validation SHALL retain draft/finalization readiness, exact-head required aggregation, trusted-base Full regression selection, and existing owner cadences. Post-merge validation SHALL not authorize preview or stable publication, replace exact-source stable candidate validation, or change permissions, budgets, or timeouts.

#### Scenario: Draft or unfinalized linked PR
- **WHEN** a draft PR or an unfinalized linked delivery is observed
- **THEN** existing PR readiness defers validation as before

#### Scenario: Finalized PR or qualifying regression repair
- **WHEN** a PR reaches its finalized head or qualifies for trusted PR-attached Full regression
- **THEN** existing PR selection, verification, and required aggregation remain in effect

#### Scenario: Successful push is not publication permission
- **WHEN** post-merge Development validation succeeds
- **THEN** preview and stable publication still require their unchanged channel-specific exact-source and package validation
