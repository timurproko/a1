## Context

Opened by the nightly regression triage from the failed run's evidence artifacts and logs; the triage re-ran nothing and edited nothing on `develop`. Every later failure with the same failed scope set appends its run below while this change is open.

## Decisions

- To be written by the maintainer once the cause is known: what failed, why, and the smallest change that fixes it without reducing validation.

## Evidence

- Run [Full regression #122](https://github.com/timurproko/a1/actions/runs/49097516163) (attempt 1, schedule) on `f21415f` at 2026-12-13T10:18:56Z:
  - `vitest-fast-resource-sensitive` (`fast-resource-sensitive`) failed on windows-2025-node22 (resource shard) with exit 1.
    - Tests: `test/repository-governance/validation-impact.test.ts`, `test/repository-governance/naming-selection.test.ts`, `test/repository-governance/pr-full-regression-history.test.ts`, `test/foundation/launch-context/cutover.test.ts`, `test/foundation/lifecycle/session-repository-context.test.ts`, `test/repository-governance/code-documentation.test.ts`, `test/foundation/release/release-state.test.ts`, `test/foundation/release/release-gc.test.ts`, `test/features/prompt-history/concurrency.integration.test.ts`, `test/features/prompt-history/store.test.ts`, `test/app/session-shell/command-message-parity.test.ts`, `test/app/session-shell/command-outcome-parity.test.ts`, and 9 more
    - Log excerpt:

      ```text
       ^[[31m❯^[[39m test/integrations/pi/components/editor-text-paste.test.ts ^[[2m(^[[22m^[[2m28 tests^[[22m^[[2m | ^[[22m^[[31m1 failed^[[39m^[[2m)^[[22m^[[33m 5712^[[2mms^[[22m^[[39m
      ^[[31m   ^[[31m×^[[31m isolated terminal paste with history=false^[[2m > ^[[22mpreserves split closing delimiters, Unicode pairs, opaque controls and following input without a native read^[[39m^[[33m 3490^[[2mms^[[22m^[[39m
      ^[[31m     → Target cannot be null or undefined.^[[39m
         ^[[32m✓^[[39m isolated terminal paste with history=false^[[2m > ^[[22mrejects an oversized fragmented body without partial insertion or swallowing following keyboard bytes^[[32m 11^[[2mms^[[22m^[[39m
         ^[[33m^[[2m✓^[[22m^[[39m isolated terminal paste with history=false^[[2m > ^[[22minvalidates an older redo branch when a new paste edit is admitted ^[[33m 436^[[2mms^[[22m^[[39m
      ^[[31m⎯⎯⎯⎯⎯⎯⎯^[[39m^[[1m^[[41m Failed Tests 1 ^[[49m^[[22m^[[31m⎯⎯⎯⎯⎯⎯⎯^[[39m
      ^[[41m^[[1m FAIL ^[[22m^[[49m test/integrations/pi/components/editor-text-paste.test.ts^[[2m > ^[[22misolated terminal paste with history=false^[[2m > ^[[22mpreserves split closing delimiters, Unicode pairs, opaque controls and following input without a native read
      ^[[31m^[[1mAssertionError^[[22m: Target cannot be null or undefined.^[[39m
      ^[[36m ^[[2m❯^[[22m test/integrations/pi/components/editor-text-paste.test.ts:^[[2m66:78^[[22m^[[39m
          ^[[90m 64| ^[[39m      ^[[35mfor^[[39m (^[[35mconst^[[39m unit ^[[35mof^[[39m body^[[33m.^[[39m^[[34msplit^[[39m(^[[32m""^[[39m)) test^[[33m.^[[39m^[[34minput^[[39m(unit)^[[33m;^[[39m
          ^[[90m 65| ^[[39m      test^[[33m.^[[39m^[[34minput^[[39m(^[[32m"\x1b[20"^[[39m)^[[33m;^[[39m test^[[33m.^[[39m^[[34minput^[[39m(^[[32m"1~ tail"^[[39m)^[[33m;^[[39m
      ^[[2m Test Files ^[[22m ^[[1m^[[31m1 failed^[[39m^[[22m^[[2m | ^[[22m^[[1m^[[32m20 passed^[[39m^[[22m^[[90m (21)^[[39m
          ^[[90m 66| ^[[39m      await vi.waitFor(() => expect(test.editor.getText().match(tagPat…
      ... 20 more lines in the run log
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
      Temporarily overriding HOME='/home/runner/work/_temp/dc7daa8c-eb8f-4a89-82b8-57d3ebc7772f' before making global git config changes
      ```

  - Last successful Full regression run: [#121](https://github.com/timurproko/a1/actions/runs/48974313093) on `e1182a9`; 2 `develop` commits since:
    - `f21415f` chore(pi)!: upgrade pinned Pi to 1.10.0 with GPT-6.3 Astra (#1007)
    - `f6501d3` fix(pi): restore upgrade proposal generation (#1006)
