## Context

Opened by the nightly regression triage from the failed run's evidence artifacts and logs; the triage re-ran nothing and edited nothing on `develop`. Every later failure with the same failed scope set appends its run below while this change is open.

## Decisions

- Classify this as environmental I/O contention exposing a pre-existing redundant lock flush, not a regression introduced by the four suspect commits. Neither release-state source nor its failing test changed between `6ef31f8` and `5a1e6b5`; the lock flush and five-second acquisition deadline also predate that range.
- Remove only the flush of ephemeral lock-owner metadata. Exclusive creation and completed owner writes remain visible to competing processes; process death still requires explicit proof before recovery. Machine loss ends every holder, so this short-lived lock does not require power-loss durability. Keep the durable state temporary-file flush, atomic replacement, all eight competing writers, and every production/test timeout unchanged.
- Drain every started test writer before cleanup, preserving all rejection evidence, so a failed assertion cannot race unfinished updates.

## Evidence

### Pre-finalization PR observations and gaps

- Implementation head `67399ceb8435b345038145d929af261ca268a949`: [Development validation run 49623454563](https://github.com/timurproko/a1/actions/runs/49623454563) was skipped while the PR remained draft; no passing PR Full regression or protected aggregate is claimed. Delivery run 49623451985 was in progress at the same observation. No polling or standalone dispatch is substituted for exact-head PR evidence.
- Finalized-head CI remains outstanding. The recorded `fast-resource-sensitive` failure on `windows-2025-node24` (resource shard), downstream orchestration failure, and all required Windows Node 22/24, Linux Node 24, and macOS Node 24 lanes remain required. An independently recurring Vitest RPC timeout must remain a CI failure; this patch does not change RPC handling or its timeout. Any blocking CI findings belong to the combined fix round, not an accepted validation exception.
- Advisory base-health snapshot: `develop` head `5a1e6b5f120b9e36c2eac2c8bb7a97a35fad9a60` has passing bounded [Development validation run 49587943234](https://github.com/timurproko/a1/actions/runs/49587943234). This does not certify exhaustive coverage: the failed Full regression run below remains the repair source.

### Focused implementation checks

- After removing the lock flush, the identical ignored slow-sync diagnostic passes in 3,486 ms: all revisions 1–8 commit, with zero lock flushes and all eight real durable state flushes retained. The five-second acquisition deadline and 20 ms polling interval are unchanged.
- The new tracked lock regression failed before the production edit because it observed the extra lock flush. It requires the real durable-state flush to complete before atomic replacement, round-trips the committed state, and requires no lock or temporary files to remain.
- `npx vitest run test/foundation/release/release-state.test.ts test/foundation/release/release-state-lock.test.ts test/foundation/release/release-state-compatibility.test.ts`: all 29 tests passed, including live/unknown ownership retention, eight competing dead-owner recoveries, Windows sharing refusals, compatibility levels, and durable-write failures.
- `npm run typecheck` and `git diff --check` passed. No assertion, writer count, timeout, budget, failed owner, or platform lane was removed or relaxed.

### Local reproduction and cause analysis

- Windows, Node `v24.22.0`, plan head `e6d12fd2`: `npx vitest run test/foundation/release/release-state.test.ts` passed all 13 tests (410 ms test time). The exact recorded 21-file `vitest-fast-resource-sensitive` invocation, retaining `--no-file-parallelism --testTimeout=30000`, passed all 342 tests in 191.80 seconds. These passes do not erase the hosted failure.
- The complete failed-run log records the competing-writers test failing after 5,719 ms with `EEXIST`, consistent with the production five-second acquisition deadline. Its `Promise.all` rejects before other writers finish, explaining the subsequent `ENOTEMPTY` teardown race. The separate Vitest `onTaskUpdate` RPC timeout is additional hosted-runner pressure, not evidence that the required aggregate is faulty.
- Diagnostic command: `npx vitest run --config .artifacts/slow-sync.config.mjs`. The ignored fixture runs the same eight real durable updates against a proven-dead owner, adding 400 ms before each real file flush. It drains all writers and records their results before cleanup. Before the fix it fails after 5,087 ms: six revisions commit, two writers reject with `EEXIST`, and six lock plus six state flushes occur. This controlled reproduction establishes the deadline failure mechanism; it does not claim measured hosted flush latency.
- The `Complete regression required` failure is downstream: incomplete failed-lane evidence must continue to fail closed. No workflow, aggregate, budget, assertion, or timeout relaxation is planned.


- Run [Full regression #124](https://github.com/timurproko/a1/actions/runs/49597453273) (attempt 1, schedule) on `5a1e6b5` at 2026-12-15T17:03:50Z:
  - `vitest-fast-resource-sensitive` (`fast-resource-sensitive`) failed on windows-2025-node24 (resource shard) with exit 1.
    - Tests: `test/repository-governance/validation-impact.test.ts`, `test/repository-governance/naming-selection.test.ts`, `test/repository-governance/pr-full-regression-history.test.ts`, `test/foundation/launch-context/cutover.test.ts`, `test/foundation/lifecycle/session-repository-context.test.ts`, `test/repository-governance/code-documentation.test.ts`, `test/foundation/release/release-state.test.ts`, `test/foundation/release/release-gc.test.ts`, `test/features/prompt-history/concurrency.integration.test.ts`, `test/features/prompt-history/store.test.ts`, `test/app/session-shell/command-message-parity.test.ts`, `test/app/session-shell/command-outcome-parity.test.ts`, and 9 more
    - Log excerpt:

      ```text
       ^[[31m❯^[[39m test/foundation/release/release-state.test.ts ^[[2m(^[[22m^[[2m13 tests^[[22m^[[2m | ^[[22m^[[31m1 failed^[[39m^[[2m)^[[22m^[[33m 17428^[[2mms^[[22m^[[39m
         ^[[33m^[[2m✓^[[22m^[[39m atomic release references^[[2m > ^[[22mpersists candidate, approval, and initial activation ^[[33m 1840^[[2mms^[[22m^[[39m
         ^[[33m^[[2m✓^[[22m^[[39m atomic release references^[[2m > ^[[22mcertifies a replacement candidate without changing the active release ^[[33m 427^[[2mms^[[22m^[[39m
         ^[[33m^[[2m✓^[[22m^[[39m atomic release references^[[2m > ^[[22mreplaces the active release without appending activation history ^[[33m 934^[[2mms^[[22m^[[39m
         ^[[33m^[[2m✓^[[22m^[[39m atomic release references^[[2m > ^[[22mkeeps ordinary launch monotonic while explicit activation can select an older target ^[[33m 3551^[[2mms^[[22m^[[39m
      ^[[31m⎯⎯⎯⎯⎯⎯⎯^[[39m^[[1m^[[41m Failed Tests 1 ^[[49m^[[22m^[[31m⎯⎯⎯⎯⎯⎯⎯^[[39m
      ^[[41m^[[1m FAIL ^[[22m^[[49m test/foundation/release/release-state.test.ts^[[2m > ^[[22matomic release references^[[2m > ^[[22mserializes competing state writers recovering a proven-dead gate owner
      ^[[31m^[[1mError^[[22m: EEXIST: file already exists, open 'C:\Users\RUNNER~1\AppData\Local\Temp\a1-release-lock-kHlEJZ\release-state.json.lock'^[[39m
      ^[[36m ^[[2m❯^[[22m acquireLock src/foundation/release/release-state.ts:^[[2m587:20^[[22m^[[39m
          ^[[90m585| ^[[39m  ^[[35mwhile^[[39m (^[[35mtrue^[[39m) {
          ^[[90m586| ^[[39m    ^[[35mtry^[[39m {
      ^[[41m^[[1m FAIL ^[[22m^[[49m test/foundation/release/release-state.test.ts^[[2m > ^[[22matomic release references^[[2m > ^[[22mserializes competing state writers recovering a proven-dead gate owner
      ^[[31m^[[1mError^[[22m: ENOTEMPTY: directory not empty, rmdir 'C:\Users\RUNNER~1\AppData\Local\Temp\a1-release-lock-kHlEJZ'^[[39m
      ^[[31m^[[2m⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/2]⎯^[[22m^[[39m
      ^[[31m⎯⎯⎯⎯⎯⎯^[[39m^[[1m^[[41m Unhandled Errors ^[[49m^[[22m^[[31m⎯⎯⎯⎯⎯⎯^[[39m
      ^[[31m^[[1m
      ... 30 more lines in the run log
      ```

  - Lane Full regression / Complete regression required failed in job `Full regression / Complete regression required` before producing owner outcomes (orchestration failure).
    - Log excerpt:

      ```text
        if (jobsResult !== "success" || records.length !== FULL_LANES.length) throw new Error("complete-regression jobs or evidence are incomplete");
                                                                                    ^
      Error: complete-regression jobs or evidence are incomplete
          at requireFullLanes (file:///home/runner/work/a1/a1/scripts/release/full-regression-evidence.mjs:131:79)
          at file:///home/runner/work/a1/a1/scripts/release/full-regression-evidence.mjs:174:20
          at ModuleJob.run (node:internal/modules/esm/module_job:561:25)
          at async node:internal/modules/esm/loader:647:26
      ##[error]Process completed with exit code 1.
      Post job cleanup.
      [command]/usr/bin/git version
      git version 2.56.1
      Temporarily overriding HOME='/home/runner/work/_temp/032fe8d9-fb74-4287-8c87-06d78f095f77' before making global git config changes
      ```

  - Last successful Full regression run: [#123](https://github.com/timurproko/a1/actions/runs/49270805927) on `6ef31f8`; 4 `develop` commits since:
    - `5a1e6b5` fix(release): retry hosted runner allocation failures (#1017)
    - `ae8ca72` fix(release): contain historical query pipe output (#1015)
    - `0430d85` fix(release): summarize changelog fallback warnings (#1014)
    - `01a9832` fix(ci): select pinned npm in publication shards (#1013)
