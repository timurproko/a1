## Context

Opened by the nightly regression triage from the failed run's evidence artifacts and logs; the triage re-ran nothing and edited nothing on `develop`. Every later failure with the same failed scope set appends its run below while this change is open.

## Decisions

- To be written by the maintainer once the cause is known: what failed, why, and the smallest change that fixes it without reducing validation.

## Evidence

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
