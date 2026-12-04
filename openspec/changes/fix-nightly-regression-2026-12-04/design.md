## Context

Opened by the nightly regression triage from the failed run's evidence artifacts and logs; the triage re-ran nothing and edited nothing on `develop`. Every later failure with the same failed scope set appends its run below while this change is open.

## Decisions

- PR 1003 (`5994fc60`) is not the introducing change: the immediately preceding Full regression [47216151929](https://github.com/timurproko/a1/actions/runs/47216151929) ran on its parent `266e5550f4e2866c9c2c7001a19dca9e720da946` and its Ubuntu log contains the same twelve ordinary-remainder assertion failures. PR 1003's diff does not touch any of the failing contracts or their inputs. There is no single root cause. The triage lists the scopes owned by two failed invocations, not independent failures in every scope. The required aggregate correctly rejects their incomplete evidence.
- `d2d0bdd5` (PR 986) deleted the archived resource-sensitive incident and execution JSON still consumed by eight tests. Preserve the original bytes as durable test evidence outside the disposable OpenSpec archive; retain missing, corrupt and ambiguous-location controls.
- `54c46409` (PR 993) deliberately reset the specifications and removed the last `obsolete-package rejection requirement` allowlist entry. Update the exact expected reason set, not the reviewed allowlist or governance rejection rules.
- `d5505303` (PR 997) deliberately changed the history border to `History N/M` and the image-limit hint to the real Settings path. Update the two overlooked shell-level assertions to those current requirements, retaining draft restoration, image limits and notice retirement assertions.
- Pi consumer metadata was not refreshed after `9c49bfee` (PR 977, dialog/theme refactoring) and `5256a6b3` (PR 1001, launch-options extraction). Regenerate only consumer lists; require all 646 export names, declaration hashes, kinds and pinned versions to remain identical.
- One Windows Node 22 core test also failed during external `tar -xzf` extraction; it passes locally after a clean dependency install and build. Treat that one observation separately from the deterministic failures; do not increase its 15-second extraction deadline or 45-second test budget.

## Evidence

### Focused verification (Windows x64, Node v24.21.0)

- Ordinary-remainder subset: `npx vitest run test/repository-governance/pinned-pi-public-api.test.ts test/repository-governance/product-identity-governance.test.ts test/repository-governance/resource-sensitive-validation.test.ts test/app/session-shell/session-shell-history.test.ts` passed all 54 tests. The evidence tests now include six additional durable-location controls, including deletion of the entire OpenSpec tree, duplicate sources, malformed directory, and missing/corrupt versions of both JSON files; every existing archive control remains.
- `npm run test:scope -- fast-resource-sensitive` ran the exact recorded serial 21-file invocation with its unchanged 30000 ms test bound. The tool wrapper stopped the command at 300 seconds, after build success and 19 files / 331 tests printed passing; this is not a successful whole-lane receipt. `npx vitest run test/repository-governance/pr-full-regression-history.test.ts test/app/session-shell/command-message-parity.test.ts --no-file-parallelism --testTimeout=30000` passed the remaining two files / four tests separately. All 21 resource files therefore have passing local observations, not one uninterrupted lane result.
- `npx vitest run test/app/session-shell/session-shell-paste.test.ts --no-file-parallelism --testTimeout=30000` passed all 84 tests, including the corrected hint. The initially observed copy acknowledgement failure did not recur in the resource invocation or the separate file run; no assertion or wait was changed to suppress it.
- `npx vitest run test/cli/pi-compatible.integration.test.ts` passed all ten tests (including actual npm pack, extraction, cold extension and executable discovery); its Windows Node 22 source-run extraction failure was not reproduced in either focused local execution. No speculative extraction change was made. Hosted Node 22 remains a CI verification gap.
- `npm run typecheck`, `npm run check:code-documentation:changed`, and pinned strict OpenSpec validation passed. Byte comparison against `d2d0bdd5^` confirms both restored JSON files are identical; comparison ignoring only `consumers` confirms all 646 Pi public API records, hashes, kinds and versions are unchanged.
- No complete ordinary remainder or full local suite was run. Linux, macOS, hosted Windows Node 22/24 and the aggregate require new exact-head CI evidence. The latest known source-run states remain those recorded below; no green hosted lane is claimed for this implementation.
- Pre-finalization PR observation: the published reproduction head retained an open implementation outcome. No current implementation-head CI result is claimed or awaited; CI and coordinator review own the next combined fix round, including any recurring extraction/copy failure. No application server or disposable app is left running.
- One `delivery base-health --repo timurproko/a1` snapshot before the implementation push: status **missing**, default `develop` head `5994fc603128c57344f501fff71016a5f01231a4`, `Development validation required` missing because there is no current default-head push evidence; no run URL was returned. Independently, the supplied scheduled Full regression is failing.

### Focused reproduction (Windows x64, Node 24)

- Installed locked dependencies with `npm ci --include=dev` and rebuilt with `npm run build`; the pool initially had no local Vitest installation.
- `npx vitest run test/repository-governance/pinned-pi-public-api.test.ts test/repository-governance/product-identity-governance.test.ts test/repository-governance/resource-sensitive-validation.test.ts test/app/session-shell/session-shell-history.test.ts test/app/session-shell/session-shell-paste.test.ts test/cli/pi-compatible.integration.test.ts --no-file-parallelism --testTimeout=30000`: 14 failed, 128 passed. Reproduced all 13 deterministic assertions from the failed run (two Pi, one identity, eight evidence, one history, one paste); packaged compatibility passed. Also observed one local copy-acknowledgement failure, not present in the source run, for separate investigation.
- Source run: ordinary remainder failed on all four platform/runtime lanes; serial resource invocation failed on both Windows runtimes. Full documentation review and Windows rendering/package/predecessor shards passed. No full local suite was run.
- The 30-second explicit bound above is the recorded resource invocation's existing bound, not a change to any timeout. Subsequent ordinary checks use their original default timeout.


- Run [Full regression #113](https://github.com/timurproko/a1/actions/runs/47327410364) (attempt 1, schedule) on `5994fc6` at 2026-12-04T11:41:05Z:
  - `vitest-fast-resource-sensitive` (`fast-resource-sensitive`) failed on windows-2025-node22 (resource shard), windows-2025-node24 (resource shard) with exit 1.
    - Tests: `test/repository-governance/validation-impact.test.ts`, `test/repository-governance/naming-selection.test.ts`, `test/repository-governance/pr-full-regression-history.test.ts`, `test/foundation/launch-context/cutover.test.ts`, `test/foundation/lifecycle/session-repository-context.test.ts`, `test/repository-governance/code-documentation.test.ts`, `test/foundation/release/release-state.test.ts`, `test/foundation/release/release-gc.test.ts`, `test/features/prompt-history/concurrency.integration.test.ts`, `test/features/prompt-history/store.test.ts`, `test/app/session-shell/command-message-parity.test.ts`, `test/app/session-shell/command-outcome-parity.test.ts`, and 9 more
    - Log excerpt:

      ```text
       ^[[31m❯^[[39m test/app/session-shell/session-shell-paste.test.ts ^[[2m(^[[22m^[[2m84 tests^[[22m^[[2m | ^[[22m^[[31m1 failed^[[39m^[[2m)^[[22m^[[33m 24393^[[2mms^[[22m^[[39m
         ^[[32m✓^[[39m OwnedUiSessionShell paste and clipboard^[[2m > ^[[22mreserves and settles the cold first Ctrl+V exactly once before any mouse paste^[[32m 154^[[2mms^[[22m^[[39m
         ^[[32m✓^[[39m OwnedUiSessionShell paste and clipboard^[[2m > ^[[22mrecords first terminal-owned inline paste through truthful framing, insertion, and settlement^[[32m 12^[[2mms^[[22m^[[39m
         ^[[33m^[[2m✓^[[22m^[[39m OwnedUiSessionShell paste and clipboard^[[2m > ^[[22mbounds near-limit URL presentation without losing its value (native) ^[[33m 439^[[2mms^[[22m^[[39m
         ^[[33m^[[2m✓^[[22m^[[39m OwnedUiSessionShell paste and clipboard^[[2m > ^[[22mbounds near-limit URL presentation without losing its value (terminal) ^[[33m 443^[[2mms^[[22m^[[39m
         ^[[32m✓^[[39m OwnedUiSessionShell paste and clipboard^[[2m > ^[[22mkeeps a failed waiting prompt recoverable and never sends its text alone^[[32m 67^[[2mms^[[22m^[[39m
         ^[[32m✓^[[39m OwnedUiSessionShell paste and clipboard^[[2m > ^[[22mkeeps an invalid image editor submission recoverable instead of rejecting its callback^[[32m 7^[[2mms^[[22m^[[39m
         ^[[32m✓^[[39m OwnedUiSessionShell paste and clipboard^[[2m > ^[[22mretains a real image chip and its bytes across rejection and explicit retry^[[32m 176^[[2mms^[[22m^[[39m
         ^[[32m✓^[[39m OwnedUiSessionShell paste and clipboard^[[2m > ^[[22mleaves Pi fullscreen selection and copying available in the comparison profile^[[32m 15^[[2mms^[[22m^[[39m
         ^[[32m✓^[[39m OwnedUiSessionShell paste and clipboard^[[2m > ^[[22mpreserves newer editor input when a pending submission is rejected^[[32m 9^[[2mms^[[22m^[[39m
         ^[[32m✓^[[39m OwnedUiSessionShell paste and clipboard^[[2m > ^[[22mrejects unsafe source size with a removable failed chip and preserves surrounding input^[[32m 110^[[2mms^[[22m^[[39m
      ... 37 more lines in the run log
      ```

  - `vitest-full-without-isolated` (`architecture`, `dependency-policy`, `dist-integration`, `documentation-full`, `fast-remainder`, `fast-resource-sensitive`, `history-compatibility`, `image-compatibility`, `launch-integration`, `naming-full`, `package-contracts`, `package-smoke`, `package-startup`, `pi-engine-conformance`, `release-update`, `rendering-stability`, `typecheck`, `unix-release`, `update-performance`, `update-predecessor`) failed on macos-15-node24, ubuntu-24.04-node24, windows-2025-node22 (core shard), windows-2025-node24 (core shard) with exit 1.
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
      Published installer smoke passed on darwin/arm64.
      Published installer smoke passed on darwin/arm64.
      Published installer smoke passed on darwin/arm64.
      Published installer smoke passed on darwin/arm64.
      Published installer smoke: update-predecessor: replacement failed
      [published installer] acquire-installer started (timeout=120000ms)
      [published installer] acquire-installer passed (1ms)
      [published installer] install-application started (timeout=300000ms)
      [published installer] install-application passed (1ms)
      [published installer] update-predecessor failed (0ms)
      [published installer] acquire-installer started (timeout=120000ms)
      [published installer] acquire-installer passed (0ms)
      [published installer] install-application started (timeout=300000ms)
      [published installer] install-application passed (0ms)
      [published installer] update-predecessor failed (0ms)
      [published installer] acquire-installer started (timeout=120000ms)
      [published installer] acquire-installer passed (0ms)
      [published installer] install-application started (timeout=300000ms)
      [published installer] install-application passed (1ms)
      [published installer] acquire-installer failed (0ms)
      Published installer smoke: acquire-installer: spawn ENOENT
      [published installer] acquire-installer started (timeout=120000ms)
      [published installer] acquire-installer passed (1ms)
      [published installer] install-application started (timeout=300000ms)
      [published installer] update-predecessor failed (1ms)
      ... 236 more lines in the run log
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
      Temporarily overriding HOME='/home/runner/work/_temp/25a910d4-47a4-45f4-ac30-abd64be84f4b' before making global git config changes
      ```

  - Last successful Full regression run: [#93](https://github.com/timurproko/a1/actions/runs/43552568568) on `c362c4e`; 0 `develop` commits since:
