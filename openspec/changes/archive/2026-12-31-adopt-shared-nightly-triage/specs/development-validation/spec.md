## REMOVED Requirements

### Requirement: Existing PR and publication authority remains separate

**Reason**: PR-attached Full regression existed only for repair branches opened by a1's own nightly triage, which the shared triage replaces.

**Migration**: Replaced by "Pull-request and publication authority remains separate", which keeps every other guarantee.

## ADDED Requirements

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

A completed scheduled Full regression or Publish run on `develop` SHALL be triaged by the reusable nightly triage of the shared delivery workflows, never by repository-specific triage logic. A failure SHALL open, or comment on, one draft fix pull request for its date. Only a scheduled Full regression whose failed jobs never got a hosted runner SHALL be rerun automatically, every job at once, up to its third attempt.

#### Scenario: Nightly test failure
- **WHEN** a scheduled Full regression or Publish run on `develop` fails with a job that ran
- **THEN** the shared triage opens a draft `fix/nightly-<date>` pull request labelled `nightly-failure`, or comments on the one already open

#### Scenario: Runner never acquired on Full regression
- **WHEN** every failed lane of a scheduled Full regression run has no steps because GitHub never gave it a hosted runner, and the run is below its third attempt
- **THEN** the whole run is rerun instead of opening a fix pull request, and `Complete regression required` still requires every lane from that one attempt

#### Scenario: Publish is never rerun
- **WHEN** a scheduled Publish run fails, whatever the cause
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
