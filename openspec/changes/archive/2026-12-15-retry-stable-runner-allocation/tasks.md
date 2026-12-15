# Tasks

## 1. Stable candidate validation retries confirmed allocation failures without repeating successful work

- [x] 1.1 Extract bounded structured allocation-failure assessment shared with diagnostics; add focused publication-client cases for confirmed evidence, mixed failures, nonempty/malformed steps, unavailable/conflicting annotations, aggregate-only failure, and the producer evidence bound.
- [x] 1.2 Carry exact source identity through release workflow observation and declarations; cover candidate identity and malformed attempt rejection with focused client and release workflow contract tests.
- [x] 1.3 Add candidate-only failed-jobs rerun with 30/60-second interruptible backoff, admission reread, two-request limit, and attempt-three ceiling; cover eventual success, repeated allocation failure, test failure after recovery, and unchanged development non-retry behavior.
- [x] 1.4 Await a strictly newer attempt for at most five minutes before accepting its outcome; cover stale status, already-completed newer attempts, current-attempt jobs, rejected/uncertain POST outcomes, acknowledgement timeout, concurrent advancement, and interrupted waits without cancel or redispatch.
- [x] 1.5 Preserve compact progress and truthful final diagnostics across retries and retained successful lanes/package artifacts; cover output boundaries and aggregate/artifact assumptions with targeted progress and workflow contracts, and document automatic recovery and persistent-outage limits in the release runbook.

## 2. Restarted preparation resumes eligible failed runs without resetting the retry ceiling

- [x] 2.1 Extend dispatch selection to inspect the newest matching failed candidate after active/successful reuse; add cases for eligible allocation failure, newer non-allocation failure, unrelated source/version, missing evidence, and no candidate.
- [x] 2.2 Reuse exhausted allocation-failed runs instead of issuing a full-workflow dispatch; cover restart at attempts one, two, and three, retained run identity, and no duplicate mutation when another observer advances the attempt.
- [x] 2.3 Update README and release runbook with same-run resume, retained successful work, finite retry budget, interruption guidance, and unchanged human Publish release; verify the descriptions against focused client/workflow tests and validate this OpenSpec change strictly.
