# development-validation Specification

## Purpose

Defines event-specific development validation so integrated default-branch commits receive exact-head product-gate evidence without conflating pull-request checks, manual diagnostics, or publication authorization.

## Requirements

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

### Requirement: Pull-request and publication authority remains separate

Pull-request validation SHALL retain draft/finalization readiness, exact-head required aggregation, and existing owner cadences, and SHALL NOT run the complete regression inside a pull request. Post-merge validation SHALL not authorize preview or stable publication, replace exact-source stable candidate validation, or change permissions, budgets, or timeouts.

#### Scenario: Draft or unfinalized linked PR
- **WHEN** a draft PR or an unfinalized linked delivery is observed
- **THEN** existing PR readiness defers validation as before

#### Scenario: Finalized PR or nightly repair
- **WHEN** a PR reaches its finalized head, including a nightly fix pull request opened by the triage
- **THEN** existing PR selection, verification, and required aggregation remain in effect without a PR-attached Full regression

#### Scenario: Successful push is not publication permission
- **WHEN** post-merge Development validation succeeds
- **THEN** preview and stable publication still require their unchanged channel-specific exact-source and package validation

### Requirement: Scheduled nightly failures use the shared triage

A completed scheduled Full regression or nightly Publish run on `develop` SHALL be triaged by the reusable nightly triage of the shared delivery workflows, never by repository-specific triage logic. A failure SHALL open, or comment on, one draft fix pull request for its date. Only a scheduled Full regression whose failed jobs never got a hosted runner SHALL be rerun automatically, every job at once, up to its third attempt.

#### Scenario: Nightly test failure
- **WHEN** a scheduled Full regression or nightly Publish run on `develop` fails with a job that ran
- **THEN** the shared triage opens a draft `fix/nightly-<date>` pull request labelled `nightly-failure`, or comments on the one already open

#### Scenario: Runner never acquired on Full regression
- **WHEN** every failed lane of a scheduled Full regression run has no steps because GitHub never gave it a hosted runner, and the run is below its third attempt
- **THEN** the whole run is rerun instead of opening a fix pull request, and `Complete regression required` still requires every lane from that one attempt

#### Scenario: Publish is never rerun
- **WHEN** a nightly Publish run from either trigger fails, whatever the cause
- **THEN** the triage requests no rerun and reports the failure

#### Scenario: Persistent startup overrun
- **WHEN** a startup budget key overran in each of the three most recent runs of the same nightly workflow
- **THEN** the shared triage opens or comments on the draft fix pull request with the three-run table, or adds it to a failed run's report, and one or two overruns stay a warning

#### Scenario: Startup evidence of a recovered run
- **WHEN** a recovered Full regression run holds a lane's startup evidence from more than one attempt
- **THEN** the startup verdict reads that lane's evidence from the latest attempt

#### Scenario: Startup evidence that cannot be judged
- **WHEN** the startup judge cannot read the downloaded evidence, such as two files for one lane from one attempt
- **THEN** the shared triage reports that the judge gave no verdict, never a clean trend

### Requirement: Nightly publication follows successful Full regression

The existing trusted Publish workflow SHALL use the shared gate to authorize at most one nightly publication. It SHALL subscribe to Full regression completion, keep its existing schedule as fallback, and use only the commit the gate identifies as tested by that night's successful scheduled Full regression. Registry publication SHALL stay serialized without replacing queued contenders.

#### Scenario: Regression finishes after the only scheduled try
- **WHEN** the nightly scheduled Publish try arrives before Full regression passes and no later scheduled try arrives
- **THEN** the scheduled try does not publish and the completion event can claim the night using the tested commit, even if develop has moved

#### Scenario: No successful regression
- **WHEN** Full regression failed, did not run, or ended green without doing the night's work
- **THEN** neither trigger authorizes publication based on that run

#### Scenario: Schedule and completion overlap
- **WHEN** both nightly triggers contend after successful Full regression
- **THEN** the shared gate authorizes only one of them to use the tested commit
