## Context

Opened by the nightly regression triage from the failed run's evidence artifacts and logs; the triage re-ran nothing and edited nothing on `develop`. Every later failure with the same failed scope set appends its run below while this change is open.

## Decisions

- The recorded producer failure is a test synchronization race, not a proven paste-framing defect. The isolated paste assertion polls for a completed text-chip marker with Vitest's default one-second retry window, although real helper startup, a classification worker with its own one-second fallback, transfer and adoption are asynchronous and the unchanged production request deadline is fifteen seconds.
- Treat this as environmental cold-helper/scheduling exposure of a pre-existing test assumption. The exact test file last changed at `9cb721e7` (#495); neither suspect change #1006 nor #1007 changes the test, bracketed-paste framer, paste executor, helper or preparation client. The upgrade may alter cold-load timing, but there is no evidence assigning a new byte-loss or framing defect to it.
- Track the terminal paste's existing completion promise in the fixture, just as the fixture already tracks clipboard pastes, and join it before checking completed UI state. Keep the existing marker/content/native-read/submission assertions and the existing post-completion polling check. No timeout, budget, coverage partition or production paste behavior changes.
- Add a controlled completion gate around a successful real forked helper result for both history modes. Reproduce the original null-marker polling failure while adoption is deliberately pending, then release the same result and prove complete text and following input survive. Do not warm the helper, substitute a fake preparer, or retry a failed producer to obtain a passing outcome.
- The lane reconstruction and Complete regression required failures are downstream consequences of the Windows Node 22 resource-shard failure; their evidence requirements stay intact.

## Evidence

### Focused diagnosis

- Original failed command: `vitest run test/integrations/pi/components/editor-text-paste.test.ts --no-file-parallelism --testTimeout=30000` within the serialized `vitest-fast-resource-sensitive` invocation; the reported assertion is line 66's `vi.waitFor` matching a completed chip before the helper completion is joined.
- Unmodified focused file on local Windows: 28 tests passed on Node 24.22.0 and 28 passed on the failed runtime Node 22.23.5. This did not naturally reproduce the hosted scheduling condition and is not reported as full-lane certification.
- Controlled real-helper diagnosis on Node 22.23.5: 30 tests passed, including both history modes deliberately observing the original `Target cannot be null or undefined` failure while a valid helper result is held pending, then releasing that same real result and checking exact submitted text plus following input and zero native clipboard reads.
- Commands: `npx --no-install vitest run test/integrations/pi/components/editor-text-paste.test.ts --no-file-parallelism --testTimeout=30000` and `npm exec --yes --package=node@22.23.5 -- node ./node_modules/vitest/vitest.mjs run test/integrations/pi/components/editor-text-paste.test.ts --no-file-parallelism --testTimeout=30000`.
- No production code, timeout constants, configured test limits or coverage owners were changed by the diagnosis. Hosted full-lane observations remain pending implementation and CI.

### Focused fix and pre-finalization observations

- The failing fragmented-paste case now awaits its tracked terminal completion before the original one-second `vi.waitFor` assertion. It additionally checks following keyboard input immediately after framing and asserts zero preparation errors. All original Unicode/control normalization, exact content, marker count, native-read and no-submission assertions remain.
- Fixed focused checks on local Windows: 36 tests passed on Node 22.23.5 and 36 on Node 24.22.0 across `editor-text-paste.test.ts` and `paste-preparation-client.test.ts`, both serialized with the unchanged `--testTimeout=30000`. Production `PASTE_READ_MS`, `PASTE_TOTAL_MS`, `PASTE_STOP_MS`, classification fallback timing, default polling timeout and validation ownership are unchanged.
- `npm run typecheck`, `npm run check:architecture`, and changed-file code documentation checks passed. The source change is test synchronization only; no product requirement changed, so the existing `skip_specs: true` remains appropriate.
- Pre-finalization PR observation: [Development validation 49102988599](https://github.com/timurproko/a1/actions/runs/49102988599), head `13ccf5e413f5b939d5abd99ceb84d7bad327a181`, completed skipped while the diagnostic implementation was still draft; Select PR Full regression, PR Full regression and the development aggregate were skipped, not passed. This is not certification of the later fix head.
- Known gaps: no hosted full-lane passing result is claimed here. The original Windows Node 22 resource owner and downstream orchestration failures remain in the triage evidence and provenance without exclusions. The exact finalized fix head still needs all selected Windows Node 22/24, Linux and macOS PR Full regression evidence and Development validation required before merge. Local focused runs and a standalone diagnostic cannot replace those gates; future run/head/selection observations belong in Actions and the handoff rather than editing a finalized archive.

### Original triage record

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
