# Spec Delta

## ADDED Requirements

### Requirement: Stable runner allocation recovery is automatic and bounded

Stable preparation SHALL automatically rerun failed jobs of its exact source-bound candidate run only when every primary failure has verified hosted-runner allocation evidence and an explicit empty step list. It SHALL retain successful jobs and candidate artifacts, wait between retries, and allow at most two retries with a maximum run attempt of three. It SHALL NOT retry test failures or grant publication authority.

#### Scenario: Confirmed allocation-only failure
- **WHEN** a matching candidate run completes unsuccessfully, every failed producer ran no steps and has only the recognized hosted-runner allocation failure annotations, and the retry budget remains
- **THEN** preparation waits, requests failed-job rerun of that same run, and continues observing without redispatching the workflow or rerunning already-successful jobs
- **AND** downstream aggregate failures alone do not disqualify an otherwise proven allocation-only failure

#### Scenario: Unproven or mixed failure
- **WHEN** any primary failure has executed steps, missing or malformed step evidence, missing or conflicting annotations, a test failure, an ordinary cancellation, or an unexplained timeout
- **THEN** preparation does not request automatic rerun and retains bounded failure diagnostics and the full-log link

#### Scenario: Retry budget exhausted
- **WHEN** the matching candidate reaches attempt three or has consumed two automatic retry requests during this invocation
- **THEN** preparation makes no further automatic retry request and reports that infrastructure recovery is exhausted without claiming validation success
- **AND** restarting preparation reuses that exhausted allocation-failed run rather than dispatching a new run to reset its retry ceiling

#### Scenario: Another run or publication phase
- **WHEN** a run does not match the selected repository, source, stable version, and candidate workflow, or the operation is development or stable package publication rather than candidate validation
- **THEN** this recovery behavior makes no retry request for it and does not change existing publication behavior

### Requirement: Stable infrastructure recovery preserves attempt identity

Preparation SHALL resume the newest eligible failed candidate for the selected source and version instead of dispatching a fresh full run. Retry admission SHALL be rechecked after backoff. A retry SHALL require acknowledgement of a newer run attempt before its outcome is accepted. Interrupted or uncertain retry observation SHALL report an unknown remote outcome without cancelling, redispatching, or blindly repeating a mutation.

#### Scenario: Command restarted after allocation failure
- **WHEN** preparation restarts with a matching failed candidate whose allocation-only failure is proven and whose run attempt is below three
- **THEN** it reuses that run and applies the remaining retry allowance without resetting the run-attempt ceiling
- **AND** matching active or successful validation retains the existing reuse behavior

#### Scenario: Stale snapshot after accepted rerun
- **WHEN** GitHub accepts a failed-job rerun but status reads still show the previous completed attempt
- **THEN** preparation waits for a newer attempt within a bounded acknowledgement period and neither accepts the old outcome nor issues another rerun request for that old attempt

#### Scenario: Another observer advanced the run
- **WHEN** the admission recheck shows that another observer already started a newer attempt or that the run is now active or successful
- **THEN** preparation observes the current matching run rather than submitting a duplicate retry

#### Scenario: Retry request or acknowledgement unavailable
- **WHEN** retry authorization is refused, its outcome is uncertain, or the newer attempt cannot be observed within the acknowledgement bound
- **THEN** preparation stops with actionable diagnostics and the run link, without claiming success or automatically dispatching a substitute run

#### Scenario: Interrupted backoff or observation
- **WHEN** the user interrupts while waiting to retry or observing the retried run
- **THEN** preparation settles local observation and reports that the command can resume the same run without cancelling remote work

#### Scenario: Retried validation succeeds
- **WHEN** the newer matching attempt completes successfully with all required validation gates satisfied
- **THEN** preparation prints the editable draft link once and still requires the human Publish release action
