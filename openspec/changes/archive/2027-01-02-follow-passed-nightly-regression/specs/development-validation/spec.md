## ADDED Requirements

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

## MODIFIED Requirements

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
