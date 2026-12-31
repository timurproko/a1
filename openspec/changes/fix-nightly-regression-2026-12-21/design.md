## Context

Opened by the nightly regression triage from the failed run's evidence artifacts and logs; the triage re-ran nothing and edited nothing on `develop`. Every later failure with the same failed scope set appends its run below while this change is open.

## Decisions

- Classify both failures as hosted-runner load exposing two slow waits, not as regressions: `develop` stayed at `23381ee` from the last green run through both failures, the same head passed on the other nights, and no assertion failed on a wrong value.
- Windows Node 22 (core shard, 2026-12-24): `rejects above 16 MiB after isolated preparation without blocking parent progress` and `uses isolated native retry without emitting terminal controls (case 2)` timed out at 15 s. Both copy one 16 MiB row. Selection extraction (`selectionCopyRowText` through `textSelectionText`) found the row's end boundary by walking `Intl.Segmenter` over every grapheme, and that walk is about ten times slower on Node 22 than on Node 24. The twelve passing Windows Node 22 core shards checked between 2026-12-16 and 2026-12-30 ran these two tests in 7.3 to 14.4 s, against 1.6 to 3.4 s in the matching Node 24 shards, so a slower runner crossed 15 s. In the product the same walk exceeds the 5-second copy deadline on Node 22 for such a row.
- Fix it in the product: `indexAtDisplayBoundary` computes the boundary directly when the row is printable ASCII, which never joins a grapheme cluster and occupies one cell per code unit; `displayWidth` already uses the same pre-check. Other text keeps the segmenter walk. No test limit changes. The new branch adds 331 bytes to the startup graph, so `config/startup-graph-baseline.json` is re-pinned with `node scripts/pi/update-startup-graph-baseline.mjs`; its file count and the Pi artifact totals are unchanged.
- Windows Node 24 (core shard, 2026-12-21): `keeps the worker alive when a native Windows lock rejects heartbeat replacement` saw the recovery worker exit with code 0 while the lock was held. The fake npm (`heartbeat-wait`) waits at most 15 s, counted from when the worker starts it, for `heartbeat-released.marker`; the test writes the marker only after its PowerShell lock helper has started, held the owner file for 3.5 s and exited. The helper was started after the worker, so its cold start counted against that wait. A worker exit code of 0 before the marker can only follow npm giving up at its deadline; the failed test ran 24 s against 5.9 to 9.7 s in the other Windows core shards checked.
- Fix it in the test: the helper starts and prints `ready` before the worker is spawned, then takes the lock when the test writes a line to it. The 15-second wait, the 3.5-second hold, the 20-second replacement timeout, the 30-second test timeout and every assertion stay as they were.

## Evidence

### Focused implementation checks

- Windows, Node `v22.24.0`, local: the two 16 MiB copy tests took 9,553 ms and 9,273 ms before the fix and 588 ms and 740 ms after it. `selectionCopyRowText` on one 16 MiB printable ASCII row took 9,719 ms before and 47 ms after; on Node `v24.21.0`, 1,461 ms before and 38 ms after.
- Heartbeat lock: delaying the helper's lock by 16 s in the earlier test reproduces the hosted failure exactly (`heartbeat I/O must not terminate the recovery owner: expected +0 to be null`). The same 16-second delay placed before the helper's `ready` passes with the new test in 20.4 s, inside its 30-second limit. Making a failed heartbeat write crash the worker fails the new test (`expected 1 to be null`).
- `npm run typecheck`, `npm run check:architecture` and `npm run check:names` passed. The startup graph policy, startup lazy imports, startup public artifact, text selection, selection copy, emoji presentation, prompt chip source, copy provenance, shell components, viewport controller, presentation lifetime, response-copy transport and update recovery test files passed on Node `v24.21.0`.
- `test/app/session-shell/session-shell-paste.test.ts` failed three to five image-paste tests locally, different ones on each run, both with and without the selection change, on a workstation running other test suites; the same file passed in every listed hosted core shard. It is outside this repair.

### Pre-finalization PR observations and gaps

- The pull request stays draft until its outcomes are ticked, so Development validation and the PR Full regression have not run on the implementation head; no passing PR evidence is claimed here. The recorded `vitest-full-without-isolated` failures on `windows-2025-node22` and `windows-2025-node24` (core shard), the downstream orchestration failure, and the Windows Node 22/24, Linux Node 24 and macOS Node 24 lanes all remain required on the finalized head.

- Run [Full regression #130](https://github.com/timurproko/a1/actions/runs/50716144954) (attempt 1, schedule) on `23381ee` at 2026-12-21T02:42:46Z:
  - `vitest-full-without-isolated` (`architecture`, `dependency-policy`, `dist-integration`, `documentation-full`, `fast-remainder`, `fast-resource-sensitive`, `history-compatibility`, `image-compatibility`, `launch-integration`, `naming-full`, `package-contracts`, `package-smoke`, `package-startup`, `pi-engine-conformance`, `release-update`, `rendering-stability`, `typecheck`, `unix-release`, `update-performance`, `update-predecessor`) failed on windows-2025-node24 (core shard) with exit 1.
    - Command: `npx vitest run --exclude test/foundation/release/package-surface.test.ts --exclude test/foundation/release/session-resume.integration.test.ts --exclude test/foundation/release/package-install.integ...`
    - Log excerpt:

      ```text
      Published installer smoke: acquire-installer: npm failed [redacted]
      Published installer smoke: install-application: npm failed [redacted]
      Published installer smoke: verify-manifest: published installer selected the wrong application package
      Published installer smoke: launch-application: npm failed [redacted]
      Published installer smoke: install-application: published installer transcript is invalid
      Published installer smoke: update-predecessor: replacement failed
      Published installer smoke: update-predecessor: replacement failed
      Published installer smoke passed on win32/x64.
      Published installer smoke passed on win32/x64.
      Published installer smoke passed on win32/x64.
      Published installer smoke passed on win32/x64.
      Published installer smoke: update-predecessor: replacement failed
      [published installer] acquire-installer started (timeout=120000ms)
      [published installer] acquire-installer passed (0ms)
      [published installer] install-application started (timeout=300000ms)
      [published installer] install-application passed (1ms)
      [published installer] update-predecessor failed (0ms)
      [published installer] acquire-installer started (timeout=120000ms)
      [published installer] acquire-installer passed (0ms)
      [published installer] install-application started (timeout=300000ms)
      [published installer] install-application passed (1ms)
      [published installer] update-predecessor failed (1ms)
      [published installer] acquire-installer started (timeout=120000ms)
      [published installer] acquire-installer passed (0ms)
      [published installer] install-application started (timeout=300000ms)
      [published installer] install-application passed (1ms)
      [published installer] acquire-installer failed (1ms)
      Published installer smoke: acquire-installer: spawn ENOENT
      [published installer] acquire-installer started (timeout=120000ms)
      [published installer] acquire-installer passed (1ms)
      [published installer] install-application started (timeout=300000ms)
      [published installer] update-predecessor failed (2ms)
      ... 91 more lines in the run log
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
      Temporarily overriding HOME='/home/runner/work/_temp/ec8fe6ff-4df0-46d6-86de-d1aae8652ee7' before making global git config changes
      ```

  - Last successful Full regression run: [#129](https://github.com/timurproko/a1/actions/runs/50570255036) on `23381ee`; 0 `develop` commits since:
- Run [Full regression #133](https://github.com/timurproko/a1/actions/runs/51502865742) (attempt 1, schedule) on `23381ee` at 2026-12-24T03:43:32Z:
  - `vitest-full-without-isolated` (`architecture`, `dependency-policy`, `dist-integration`, `documentation-full`, `fast-remainder`, `fast-resource-sensitive`, `history-compatibility`, `image-compatibility`, `launch-integration`, `naming-full`, `package-contracts`, `package-smoke`, `package-startup`, `pi-engine-conformance`, `release-update`, `rendering-stability`, `typecheck`, `unix-release`, `update-performance`, `update-predecessor`) failed on windows-2025-node22 (core shard) with exit 1.
    - Command: `npx vitest run --exclude test/foundation/release/package-surface.test.ts --exclude test/foundation/release/session-resume.integration.test.ts --exclude test/foundation/release/package-install.integ...`
    - Log excerpt:

      ```text
      Published installer smoke: acquire-installer: npm failed [redacted]
      Published installer smoke: install-application: npm failed [redacted]
      Published installer smoke: verify-manifest: published installer selected the wrong application package
      Published installer smoke: launch-application: npm failed [redacted]
      Published installer smoke: install-application: published installer transcript is invalid
      Published installer smoke: update-predecessor: replacement failed
      Published installer smoke: update-predecessor: replacement failed
      Published installer smoke passed on win32/x64.
      Published installer smoke passed on win32/x64.
      Published installer smoke passed on win32/x64.
      Published installer smoke passed on win32/x64.
      Published installer smoke: update-predecessor: replacement failed
      [published installer] acquire-installer started (timeout=120000ms)
      [published installer] acquire-installer passed (0ms)
      [published installer] install-application started (timeout=300000ms)
      [published installer] install-application passed (2ms)
      [published installer] update-predecessor failed (0ms)
       ^[[32m✓^[[39m test/foundation/release/update-recovery.test.ts ^[[2m(^[[22m^[[2m38 tests^[[22m^[[2m | ^[[22m^[[33m4 skipped^[[39m^[[2m)^[[22m^[[33m 18198^[[2mms^[[22m^[[39m
         ^[[33m^[[2m✓^[[22m^[[39m cancellation-safe package replacement^[[2m > ^[[22mwaits for detached npm settlement despite running and final journal callback failures ^[[33m 1262^[[2mms^[[22m^[[39m
         ^[[33m^[[2m✓^[[22m^[[39m cancellation-safe package replacement^[[2m > ^[[22mkeeps the worker alive when a native Windows lock rejects heartbeat replacement ^[[33m 6467^[[2mms^[[22m^[[39m
         ^[[33m^[[2m✓^[[22m^[[39m cancellation-safe package replacement^[[2m > ^[[22mrestores prior-release launchers after successful npm is followed by activation failure ^[[33m 554^[[2mms^[[22m^[[39m
         ^[[33m^[[2m✓^[[22m^[[39m cancellation-safe package replacement^[[2m > ^[[22mdoes not launch a partial target when npm failed after writing its entry ^[[33m 501^[[2mms^[[22m^[[39m
      ... 129 more lines in the run log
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
      Temporarily overriding HOME='/home/runner/work/_temp/cf1e2322-a036-4c89-822f-76a53cef35c5' before making global git config changes
      ```

  - Last successful Full regression run: [#132](https://github.com/timurproko/a1/actions/runs/51239763699) on `23381ee`; 0 `develop` commits since:
