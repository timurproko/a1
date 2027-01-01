# Design

## Context

Opened by nightly triage from the completed run's latest attempt. The workflow did not edit the default branch.

## Decisions

- Classify the failure as a timing assumption in the test, exposed by #1022 (pinned Pi 1.12.0), not as a product regression or the runner. One test failed, on macOS only: `pi-compatible-lifecycle` expected the owned UI frame to show `fixture-response`, but the captured terminal output held only the startup frames. `Validate publication lanes` and `Publication result` only aggregate that lane. The same commit passed Full regression (run 53211435662) on every lane, including macOS, and passed every other lane of this run.
- pi-tui 1.10 drew every content frame at a fixed 16 ms interval. pi-tui 1.12 spaces content frames by twice the median cost of the last five frames, capped at 100 ms. The test's `frame()` helper flushed engine events, slept a fixed 20 ms and read the terminal writes, so on a slow runner, where first frames are expensive, the frame that draws the reply had not been drawn yet.
- Wait for the frame instead of sleeping: `frame(f, ...expected)` flushes engine events, then waits with `vi.waitFor` until the captured output contains every expected text. The four calls that asserted after the fixed sleep, and the two that wrapped it in their own `vi.waitFor`, now pass their texts to the helper. Each expected text is unchanged. No assertion, budget, timeout or coverage is weakened: the test timeouts stay at 15 and 20 seconds, and content that is never drawn still fails the test.
- No other test reads the real Pi renderer's frames after a fixed delay. The session-shell tests that sleep before reading frames drive a controlled presentation clock, call `renderNow()` or render the root component directly.
- Develop had no later fix: `6effb06` is both the failed head and the develop head when this change started.

## Evidence

Nightly `Nightly development publication` on the default branch failed at 6effb06: https://github.com/timurproko/a1/actions/runs/53212256479

### Validate sequential (darwin-node24, macos-15, 24)

Failed step: Validate the exact package

Failing tests:
- test/composition/pi-compatible-lifecycle.integration.test.ts > Pi compatibility through real A1 composition and SDK lifecycle > waits for extension startup before the one-shot initial prompt and displays owned UI surfaces

```text
    {
      "id": "vitest-full-without-isolated",
      "command": "npx vitest run --exclude test/foundation/release/package-surface.test.ts --exclude test/foundation/release/session-resume.integration.test.ts --exclude test/foundation/release/package-install.integration.test.ts --exclude test/foundation/release/package-startup.integration.test.ts --exclude test/foundation/release/update-performance.integration.test.ts --exclude test/integrations/pi/tui-runtime/rendering-smoke.test.ts --exclude test/integrations/pi/tui-runtime/input-responsiveness-smoke.test.ts --exclude test/integrations/pi/tui-runtime/rendering-budgets.test.ts --exclude test/integrations/pi/tui-runtime/content-producer.test.ts --exclude test/integrations/pi/tui-runtime/rendering-producer.test.ts --exclude test/integrations/pi/tui-runtime/input-responsiveness-budgets.test.ts --exclude test/integrations/pi/tui-runtime/input-producer.test.ts --exclude test/repository-governance/validation-impact.test.ts --exclude test/repository-governance/naming-selection.test.ts --exclude test/foundation/launch-context/cutover.test.ts --exclude test/foundation/lifecycle/session-repository-context.test.ts --exclude test/repository-governance/code-documentation.test.ts --exclude test/foundation/release/release-state.test.ts --exclude test/foundation/release/release-gc.test.ts --exclude test/features/prompt-history/concurrency.integration.test.ts --exclude test/features/prompt-history/store.test.ts --exclude test/app/session-shell/command-message-parity.test.ts --exclude test/app/session-shell/command-outcome-parity.test.ts --exclude test/app/session-shell/session-shell.test.ts --exclude test/app/session-shell/session-shell-paste.test.ts --exclude test/app/session-shell/paste-executor.test.ts --exclude test/app/session-shell/clipboard-executor-lifecycle.test.ts --exclude test/app/session-shell/clipboard-packaged.test.ts --exclude test/integrations/pi/components/editor-text-paste.test.ts --exclude test/integrations/pi/engine/compaction-progress.integration.test.ts --exclude test/app/session-shell/prompt-history-controller.test.ts --exclude test/foundation/release/update-activation.test.ts --exclude test/foundation/release/update-predecessor.integration.test.ts --maxWorkers=2 --testTimeout=30000",
      "exitCode": 1,
      "durationMs": 266575,
      "scopes": [
        "typecheck",
        "architecture",
        "fast-remainder",
        "fast-resource-sensitive",
        "documentation-full",
        "naming-full",
        "rendering-stability",
        "dist-integration",
        "launch-integration",
        "pi-engine-conformance",
        "release-update",
        "update-performance",
        "package-smoke",
        "package-contracts",
        "package-startup",
        "image-compatibility",
        "history-compatibility",
        "unix-release",
        "dependency-policy",
        "update-predecessor"
      ],
      "evidence": {
        "executionClass": "bounded-parallel",
        "fileParallelism": true,
        "maxWorkers": 2,
        "timeoutMs": 30000,
        "timeoutSource": "explicit",
        "retries": 0,
        "perFileTiming": "vitest-default-reporter"
      }
    }
  ]
}
##[error]Process completed with exit code 1.
```

### Validate publication lanes

Failed step: Require every planned validation lane

```text
##[endgroup]
##[group]Operating System
Ubuntu
24.04.5
LTS
##[endgroup]
##[group]Runner Image
Image: ubuntu-24.04
Version: 20261129.29.1
Included Software: https://github.com/actions/runner-images/blob/ubuntu24/20261129.29/images/ubuntu/Ubuntu2404-Readme.md
Image Release: https://github.com/actions/runner-images/releases/tag/ubuntu24%2F20261129.29
##[endgroup]
##[group]GITHUB_TOKEN Permissions
Actions: read
Contents: read
Metadata: read
##[endgroup]
Secret source: Actions
Cache mode: write
Prepare workflow directory
Prepare all required actions
Complete job name: Validate publication lanes
##[group]Run set -euo pipefail
set -euo pipefail
test "$SEQUENTIAL" = success
if [ "$MODE" = develop ]; then
  test "$WINDOWS_SHARDS" = skipped
  test "$WINDOWS_LANES" = skipped
else
  test "$WINDOWS_SHARDS" = success
  test "$WINDOWS_LANES" = success
fi
shell: /usr/bin/bash --noprofile --norc -e -o pipefail {0}
env:
  MODE: nightly
  SEQUENTIAL: failure
  WINDOWS_SHARDS: success
  WINDOWS_LANES: success
##[endgroup]
##[error]Process completed with exit code 1.
```

### Publication result

Failed step: Require the selected outcome

```text
##[endgroup]
##[group]Run set -euo pipefail
set -euo pipefail
test "$PLAN" = success
if [ "$WORK" != true ]; then
  echo "$VERSION already exists; successful no-op." >> "$GITHUB_STEP_SUMMARY"
else
  test "$PACKAGE" = success
  # Invariant: only stable publication skips validation, because it adopts candidate-validated bytes.
  if [ "$MODE" = stable ]; then test "$VALIDATE" = skipped; else test "$VALIDATE" = success; fi
  if [ "$MODE" != candidate ]; then
    test "$PUBLISH" = success
    test "$POST_PUBLISH" = success
    test "$PROMOTE" = success
    test "$COMPLETE" = success
  fi
  if [ "$MODE" = candidate ]; then
    echo "$VERSION candidate validation passed; publishing its draft Release now publishes npm." >> "$GITHUB_STEP_SUMMARY"
  elif [ "$MODE" = stable ]; then
    echo "$VERSION is published to npm latest; the Release asset and master are complete." >> "$GITHUB_STEP_SUMMARY"
  else
    echo "$VERSION completed its required verification and publication outcome." >> "$GITHUB_STEP_SUMMARY"
  fi
fi
shell: /usr/bin/bash --noprofile --norc -e -o pipefail {0}
env:
  PLAN: success
  WORK: true
  BUILD: true
  INSTALLER_BUILD: true
  PACKAGE: success
  VALIDATE: failure
  PUBLISH: skipped
  POST_PUBLISH: skipped
  PROMOTE: skipped
  COMPLETE: skipped
  MODE: nightly
  VERSION: 0.2.7-dev.1405
##[endgroup]
##[error]Process completed with exit code 1.
```

### Merges since the last green night (21ee04d)

- 6effb060 fix(ci): call the nightly gate on every event
- 87f0742c chore: bump cross-spawn from 7.1.2 to 8.0.0 in the version-updates group
- f83f277b fix(pi): map the compacted history notice
- acb0c54e fix(ci): nightly failure 2027-01-01
- 6070e505 ci: start the nightly full regression in the early morning
- c552aa81 chore(deps): move typescript to 7.1.2 and drop the preview compiler
- 31e1dbfa chore(deps): bump semver to 7.8.6 and nonrecursive-glob-match to 1.1.15
- 215250e3 upgrade(pi): upgrade pinned Pi to 1.12.0
- cbdff5ee chore: bump the version-updates group across 1 directory with 5 updates
- a1afd178 chore: bump the version-updates group with 10 updates
- 7e23aa65 fix(deps): take cross-spawn 7.1.2 for the Windows command-injection fix
- 4deeff1c refactor(ci): remove the unused PR inputs from full regression
- 15c55316 fix(ci): keep a rerun from cancelling the current head's CI run
- a479869d chore(ci): adopt the shared nightly triage
- 6c3bc0d1 chore(ci): group monthly Dependabot updates
- ba9f0733 chore(ci): run the nightly full regression at 01:17 UTC and publish at 01:47 UTC
- fe0db1d5 chore(pi): remove the skip option and its label
- 7851176f chore(governance): enable Dependabot alerts and security updates
- 5437fc26 fix(ci): read OpenSpec finalization from the shared action
- 52ded7ee chore(regression): repair the 2026-12-21 full regression failure

### Verification

- With pi-tui's content frame interval held at its 100 ms cap (a temporary spy on `getRenderInterval`), the old helper fails `pi-compatible-lifecycle` with the CI assertion (`expected '…' to contain 'fixture-response'`) in the failing test and in the one that shares the helper. The new helper passes all 13 tests under the same spy.
- Without the spy, `npx vitest run test/composition/pi-compatible-lifecycle.integration.test.ts` passed 13 of 13 tests in 10 consecutive rounds.
- `tsc -p tsconfig.json --noEmit`, `npm run check:names` and `node scripts/governance/check-code-documentation.mjs --mode full` pass.
