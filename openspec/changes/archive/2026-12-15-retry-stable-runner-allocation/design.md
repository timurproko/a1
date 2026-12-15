# Design

## Context

See proposal.md for the failure and scope. In the inspected code:

- `publication-client.mjs` already recognizes explicit empty job steps plus the exact hosted-runner acquisition annotation, but only to choose manual recovery guidance. Its diagnostic cap is four producer jobs.
- `dispatchStableValidation` reuses active or successful matching runs; failed runs cause a fresh dispatch. `waitForStableValidation` observes run identity by ID but does not currently receive the selected source or track `run_attempt`.
- `runRelease` has the selected source and performs ordinary authoritative source, draft, tag, and registry checks before dispatch.
- `release-candidate.yml` calls `publish.yml` in non-publishing candidate mode. The shared workflow keeps the exact package pair and platform validation artifacts under the run, with downstream validation and result gates. Successful package production need not be repeated for a macOS job that never acquired a runner.
- Existing publication-client tests use injected GitHub responses, sleeps, signals, and terminal paint replay; they already cover narrow allocation classification and explicitly require development publication not to auto-retry.

## Goals / Non-Goals

**Goals:** Keep infrastructure recovery within the same source/version/run, retain passing work, make retry admission conservative, and make command restart safe after a pending or accepted retry.

**Non-Goals:** Guarantee GitHub runner availability; provision self-hosted runners; change macOS images; retry flaky tests or measured startup failures; change develop publication; remove validation lanes; automatically publish the draft; add a background retry service.

## Decisions

### 1. Share structured evidence, not formatted error text

Extract a bounded read/assessment boundary from the existing diagnostics rather than parsing the human-readable failure message. Every primary failed job must be completed, have an explicit empty `steps` array, and have nonempty failure annotations consisting exclusively of the exact recognized allocation message. Require at least one such producer; ignore only the two existing downstream aggregate identities. Missing data, conflicting annotations, unexpected producers, malformed pages, and producer counts beyond the existing evidence bound refuse automatic recovery. Keep existing failure text available for terminal outcomes.

Alternatives: retry every cancellation (can hide real failures), or use substring matching (can mistake an assertion containing runner text for infrastructure evidence). Both are rejected.

### 2. Use GitHub failed-jobs rerun on the same candidate

Carry `source` from `runRelease` into stable observation and its type declarations. Validate candidate workflow path, event, branch, source SHA, stable version title, run ID, and positive integer attempt before retry admission. Issue `POST repos/{repository}/actions/runs/{runId}/rerun-failed-jobs` only from candidate observation. Do not retry npm publication or use a new `workflow_dispatch` as recovery.

Successful lanes and package artifacts stay in the same run; GitHub also reruns failed dependent gates. Tests must cover those gates and the retained successful package/lane evidence. No aggregate condition is weakened. If workflow contracts reveal that a retained artifact is not usable, fail closed rather than adding full-workflow retry as a fallback.

Alternative: automatic full-workflow dispatch is easier but repeats expensive passing Windows/Linux lanes and rebuilds the candidate unnecessarily.

### 3. Bound recovery using persisted run attempts

At most two accepted automatic requests per observation, and only while GitHub's current `run_attempt` is below three. Back off 30 seconds before attempt two and 60 seconds before attempt three, using the existing injectable and interruptible wait boundary. Re-read run identity, status, attempt, current jobs, and annotations after backoff immediately before mutation. If another observer advanced the run, observe it rather than submitting a duplicate retry.

Dispatch selection still prefers matching active or successful runs. When neither exists, inspect the newest matching failed run only; reuse a proven allocation-only failure even when its retry allowance is exhausted, letting observation report exhaustion instead of silently creating another run and resetting the ceiling. Ordinary non-allocation failures retain the existing explicit command retry behavior; never select an older allocation failure over a newer test failure.

Alternative: a per-process retry counter alone resets on every command restart. Local receipt files add synchronization and portability burdens without improving the conservative run-attempt ceiling.

### 4. Await acknowledgement of a newer attempt

After one retry POST, poll the same run for at most five minutes until a strictly newer attempt appears, using the existing five-second interval. Previous completed-attempt snapshots must not be interpreted as a fresh failure or success. Once acknowledged, read the newer attempt's jobs so prior failures do not contaminate classification; update attempt/progress state while preserving terminal output safety. A newer attempt may already be complete when first observed.

If a POST fails with uncertain outcome, do not repeat it or dispatch a replacement; stop with the run link and unknown-outcome/resume guidance. Permission refusal gets actionable authorization guidance without changing token scopes. If acknowledgement times out, preserve the same unknown-outcome guidance. Cancellation settles waits, removes handlers, and never cancels remote work.

### 5. Keep success and exhaustion explicit

Print a concise infrastructure retry notice with the next attempt and same full-log URL, not a terminal release-failure report before recovery has finished. Final exhaustion retains failed producer diagnostics and explains the retry ceiling. An actual test failure in a retried attempt stops immediately. Only successful candidate validation returns to the ordinary one-time draft-link handoff; native human Publish release remains mandatory.

## Risks / Trade-offs

- Persistent macOS capacity shortage → bounded retries reduce manual work but cannot guarantee publication; preserve clear infrastructure diagnostics after exhaustion.
- Actions read visibility or missing rerun permission → fail closed, do not broaden credentials or treat missing evidence as retry authorization.
- GitHub status propagation and concurrent CLI observers → admission reread and newer-attempt acknowledgement prevent ordinary duplicate requests; GitHub offers no atomic conditional rerun, so an irreducible final-read/POST race remains and must be documented rather than claiming distributed exactly-once behavior.
- Failed-job reruns reuse previous successful work → retain exact run/package provenance and exercise aggregate and artifact assumptions in targeted workflow contracts; do not rebuild or accept a different package.
- Existing terminal output and develop behavior → retain separate candidate admission and use focused progress, cancellation, and development non-retry regression tests.

## Migration Plan

Land ordinary source/type/test/documentation changes; no repository settings, secrets, runner pools, or workflow permission changes are required. The next invocation from updated develop gains recovery behavior, including resumption of an existing matching failed candidate. A new develop head cannot reuse a candidate for an older source. Rolling back the client changes restores manual retry guidance without changing remote run artifacts or publication gates.
