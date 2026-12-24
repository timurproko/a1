## Context

Opened by the nightly regression triage from the failed run's evidence artifacts and logs; the triage re-ran nothing and edited nothing on `develop`. Every later failure with the same failed scope set appends its run below while this change is open.

## Decisions

- To be written by the maintainer once the cause is known: what failed, why, and the smallest change that fixes it without reducing validation.

## Evidence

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
