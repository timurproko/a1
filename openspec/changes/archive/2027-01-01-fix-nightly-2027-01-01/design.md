# Design

## Context

Opened by nightly triage from the completed run's latest attempt. The workflow did not edit the default branch.

## Decisions

- Classify every failure as a regression from merges since the last green night, not as the environment: `develop` moved from `21ee04d` to `c552aa8`, and each failing test fails locally at `c552aa8`. Develop had no later fix when this change started.
- #1022 (pinned Pi 1.12.0) broke five tests. Pi 1.12 added the `show-link-urls` setting with its `onShowLinkUrlsChange` callback, the `compacted-history-notice` source, and regenerated parity fixtures whose digests moved. Record the setting and callback in `config/baselines/modal-surface-inventory.json` and `config/baselines/pinned-pi-command-workflow-outcomes.json` in upstream order, expect 136 ledger records, and take the two regenerated fixture digests in `config/baselines/pi-parity-acceptance.json`.
- #1022 also caused a product regression behind `editor-autocomplete-placement`: pi-tui 1.12 replaced the editor's private `buildVisualLineMap(width)` with `getVisualLayout(width).rows`. Prompt composition still looked for the old method, fell back to a plain grapheme wrap that splits atomic chips differently, and measured a different row count than the editor draws: the bottom border broke at width 24 and an extra border row appeared at width 12. Fix it in the product by reading `getVisualLayout(width).rows`, within the unchanged startup graph byte budget, and add a test that frames a force-wrapped atomic chip with exactly one border above and below in both editor modes.
- #1030 (Actions group update, `actions/download-artifact` v8.0.2) broke `publication-client`, which typed the old download-artifact commit. Hold the result job to the one pin every other publication job uses; the repository governance test keeps owning full-commit immutability.
- #1033 (shared nightly triage) removed `pr-full-regression-history.test.ts` from the `fast-resource-sensitive` scope, and `validation-tier` typed the old count of 21. Compare the serialized evidence with that scope's list in `config/validation-suites.json`.
- #1029 (npm group update) had two causes. Under Vitest 5 (from 3.2.7), `vi.fn(existingMock)` returns that same mock, so the per-reporter spies in `herdr-reporter` recorded every reporter's calls; each spy now wraps the shared command.
- #1029's tsx 4.23.16 (from 4.20.3) caused the Windows-only `EBUSY` in `package-message-parity`: a producer's first uncached module load starts esbuild's long-lived transform service in the producer's working directory, and the worker entered the disposable request home before loading. On a fresh runner the service held that home, so the first capture of each producer could not remove it. Fix it in the test worker, which now loads its modules from the repository and only then enters the home. The capture harness can give producers their own temporary folder, and a new test loads both producers from an empty transform cache and removes the request home while they stay alive.
- The `windows-2025, node 22` and `windows-2025, node 24` jobs failed only while reconstructing their lanes from the failed core shard, so the core shard fixes cover them. No assertion, budget, timeout or coverage is weakened: typed pins now derive from their owners, and two tests are added.

## Evidence

### Focused implementation checks

- Windows, Node `v24.21.0`, local, at `c552aa8`: the nine tests that failed on every lane failed in eight files. `package-message-parity` failed with `EBUSY` when the workers had an empty temporary folder and passed with a warm tsx transform cache, matching the fresh hosted runners.
- Bisection of the `EBUSY`: with an empty transform cache, the unchanged worker under tsx 4.20.3 left the request home removable; under tsx 4.23.16 the home stayed locked until only the two esbuild service processes were ended, while both producers stayed alive. With the fix, both esbuild services still start and the home is removed.
- After the fixes: 15 covering test files passed (598 tests), including `package-message-parity` with an empty transform cache (14 tests) and the editor, settings and architecture tests that reach the changed editor code.
- Each added or edited test failed against code it should reject: the old editor lookup failed the padding-0 row test and both new chip tests (editor without history); ignoring the history editor's own layout failed them with history; `vi.fn(f.command)` failed both `herdr-reporter` tests; a planner dropping one resource-sensitive file failed `validation-tier`; a different result-job download-artifact pin failed `publication-client`; the previous worker failed the new capture test with `EBUSY`.
- `npm run typecheck`, `npm run check:architecture` (startup graph within its 1,776,084-byte maximum), `npm run check:names` and the full code documentation check passed.
- Known gap, outside this failure: `node scripts/pi/sync-pi-inventories.mjs --check` reports the new `compacted-history-notice.js` modal component as unmapped. It is not a CI gate and is left for separate work.

### Pre-finalization PR observations and gaps

- Development validation and the PR Full regression run on the implementation head after the outcomes are ticked; no passing PR evidence is claimed here.

Nightly `Full regression` on the default branch failed at c552aa8: https://github.com/timurproko/a1/actions/runs/53113478352

### Full regression / Complete non-physical regression (ubuntu-24.04, node 24)

Failed step: Run complete non-physical validation

Failing tests:
- test/repository-governance/pi-modal-surface-inventory.test.ts > pinned Pi modal transition graph > maps every nested node, transition, specialized controller, and restoration target
- test/repository-governance/pi-parity-evidence.test.ts > Pi parity machine-readable evidence > classifies the failed candidate fixtures as regression evidence
- test/repository-governance/pinned-pi-source-ledger.test.ts > pinned Pi source ledger governance > accepts the complete independently verified pinned ledger
- test/repository-governance/publication-client.test.ts > publication failure reporting > summarizes a failed publication in the result job before the unchanged outcome requirement
- test/repository-governance/validation-tier.test.ts > validation tier planning > serializes smoke and full rendering evidence outside the fast worker pool
- test/features/owned-ui/herdr-reporter.test.ts > endpoint-ready fenced Core reporting > promotes the newest ready successor after a bounded predecessor write settles
- test/features/owned-ui/herdr-reporter.test.ts > endpoint-ready fenced Core reporting > retains legacy publication lineage and refuses a later legacy reservation
- test/integrations/pi/engine/workflows.test.ts > pinned Pi command and input workflows > matches the independently recorded upstream command, hidden-route, and settings manifests
- test/integrations/pi/components/editor-autocomplete-placement.test.ts > above-prompt autocomplete (history=false) > keeps wrapped, Unicode, atomic, and scrolled body rows intact with padding 0

```text
    {
      "id": "vitest-full-without-isolated",
      "command": "npx vitest run --exclude test/foundation/release/package-surface.test.ts --exclude test/foundation/release/session-resume.integration.test.ts --exclude test/foundation/release/package-install.integration.test.ts --exclude test/foundation/release/package-startup.integration.test.ts --exclude test/foundation/release/update-performance.integration.test.ts --exclude test/integrations/pi/tui-runtime/rendering-smoke.test.ts --exclude test/integrations/pi/tui-runtime/input-responsiveness-smoke.test.ts --exclude test/integrations/pi/tui-runtime/rendering-budgets.test.ts --exclude test/integrations/pi/tui-runtime/content-producer.test.ts --exclude test/integrations/pi/tui-runtime/rendering-producer.test.ts --exclude test/integrations/pi/tui-runtime/input-responsiveness-budgets.test.ts --exclude test/integrations/pi/tui-runtime/input-producer.test.ts --exclude test/repository-governance/validation-impact.test.ts --exclude test/repository-governance/naming-selection.test.ts --exclude test/foundation/launch-context/cutover.test.ts --exclude test/foundation/lifecycle/session-repository-context.test.ts --exclude test/repository-governance/code-documentation.test.ts --exclude test/foundation/release/release-state.test.ts --exclude test/foundation/release/release-gc.test.ts --exclude test/features/prompt-history/concurrency.integration.test.ts --exclude test/features/prompt-history/store.test.ts --exclude test/app/session-shell/command-message-parity.test.ts --exclude test/app/session-shell/command-outcome-parity.test.ts --exclude test/app/session-shell/session-shell.test.ts --exclude test/app/session-shell/session-shell-paste.test.ts --exclude test/app/session-shell/paste-executor.test.ts --exclude test/app/session-shell/clipboard-executor-lifecycle.test.ts --exclude test/app/session-shell/clipboard-packaged.test.ts --exclude test/integrations/pi/components/editor-text-paste.test.ts --exclude test/integrations/pi/engine/compaction-progress.integration.test.ts --exclude test/app/session-shell/prompt-history-controller.test.ts --exclude test/foundation/release/update-activation.test.ts --exclude test/foundation/release/update-predecessor.integration.test.ts --maxWorkers=2 --testTimeout=30000",
      "exitCode": 1,
      "durationMs": 207996,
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

### Full regression / Complete non-physical regression (macos-15, node 24)

Failed step: Run complete non-physical validation

Failing tests:
- test/repository-governance/pi-modal-surface-inventory.test.ts > pinned Pi modal transition graph > maps every nested node, transition, specialized controller, and restoration target
- test/repository-governance/pi-parity-evidence.test.ts > Pi parity machine-readable evidence > classifies the failed candidate fixtures as regression evidence
- test/repository-governance/pinned-pi-source-ledger.test.ts > pinned Pi source ledger governance > accepts the complete independently verified pinned ledger
- test/repository-governance/publication-client.test.ts > publication failure reporting > summarizes a failed publication in the result job before the unchanged outcome requirement
- test/repository-governance/validation-tier.test.ts > validation tier planning > serializes smoke and full rendering evidence outside the fast worker pool
- test/features/owned-ui/herdr-reporter.test.ts > endpoint-ready fenced Core reporting > promotes the newest ready successor after a bounded predecessor write settles
- test/features/owned-ui/herdr-reporter.test.ts > endpoint-ready fenced Core reporting > retains legacy publication lineage and refuses a later legacy reservation
- test/integrations/pi/components/editor-autocomplete-placement.test.ts > above-prompt autocomplete (history=false) > keeps wrapped, Unicode, atomic, and scrolled body rows intact with padding 0
- test/integrations/pi/engine/workflows.test.ts > pinned Pi command and input workflows > matches the independently recorded upstream command, hidden-route, and settings manifests

```text
    {
      "id": "vitest-full-without-isolated",
      "command": "npx vitest run --exclude test/foundation/release/package-surface.test.ts --exclude test/foundation/release/session-resume.integration.test.ts --exclude test/foundation/release/package-install.integration.test.ts --exclude test/foundation/release/package-startup.integration.test.ts --exclude test/foundation/release/update-performance.integration.test.ts --exclude test/integrations/pi/tui-runtime/rendering-smoke.test.ts --exclude test/integrations/pi/tui-runtime/input-responsiveness-smoke.test.ts --exclude test/integrations/pi/tui-runtime/rendering-budgets.test.ts --exclude test/integrations/pi/tui-runtime/content-producer.test.ts --exclude test/integrations/pi/tui-runtime/rendering-producer.test.ts --exclude test/integrations/pi/tui-runtime/input-responsiveness-budgets.test.ts --exclude test/integrations/pi/tui-runtime/input-producer.test.ts --exclude test/repository-governance/validation-impact.test.ts --exclude test/repository-governance/naming-selection.test.ts --exclude test/foundation/launch-context/cutover.test.ts --exclude test/foundation/lifecycle/session-repository-context.test.ts --exclude test/repository-governance/code-documentation.test.ts --exclude test/foundation/release/release-state.test.ts --exclude test/foundation/release/release-gc.test.ts --exclude test/features/prompt-history/concurrency.integration.test.ts --exclude test/features/prompt-history/store.test.ts --exclude test/app/session-shell/command-message-parity.test.ts --exclude test/app/session-shell/command-outcome-parity.test.ts --exclude test/app/session-shell/session-shell.test.ts --exclude test/app/session-shell/session-shell-paste.test.ts --exclude test/app/session-shell/paste-executor.test.ts --exclude test/app/session-shell/clipboard-executor-lifecycle.test.ts --exclude test/app/session-shell/clipboard-packaged.test.ts --exclude test/integrations/pi/components/editor-text-paste.test.ts --exclude test/integrations/pi/engine/compaction-progress.integration.test.ts --exclude test/app/session-shell/prompt-history-controller.test.ts --exclude test/foundation/release/update-activation.test.ts --exclude test/foundation/release/update-predecessor.integration.test.ts --maxWorkers=2 --testTimeout=30000",
      "exitCode": 1,
      "durationMs": 294405,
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

### Full regression / Complete non-physical regression (windows-2025, node 24, core)

Failed step: Run complete non-physical validation shard

Failing tests:
- test/cli/package-message-parity.test.ts > independent pinned package command transcripts > matches both model aliases and operational errors at color level 0
- test/cli/package-message-parity.test.ts > independent pinned package command transcripts > matches both model aliases and operational errors at color level 1
- test/repository-governance/pi-modal-surface-inventory.test.ts > pinned Pi modal transition graph > maps every nested node, transition, specialized controller, and restoration target
- test/repository-governance/pi-parity-evidence.test.ts > Pi parity machine-readable evidence > classifies the failed candidate fixtures as regression evidence
- test/repository-governance/pinned-pi-source-ledger.test.ts > pinned Pi source ledger governance > accepts the complete independently verified pinned ledger
- test/repository-governance/publication-client.test.ts > publication failure reporting > summarizes a failed publication in the result job before the unchanged outcome requirement
- test/repository-governance/validation-tier.test.ts > validation tier planning > serializes smoke and full rendering evidence outside the fast worker pool
- test/features/owned-ui/herdr-reporter.test.ts > endpoint-ready fenced Core reporting > promotes the newest ready successor after a bounded predecessor write settles
- test/features/owned-ui/herdr-reporter.test.ts > endpoint-ready fenced Core reporting > retains legacy publication lineage and refuses a later legacy reservation
- test/integrations/pi/components/editor-autocomplete-placement.test.ts > above-prompt autocomplete (history=false) > keeps wrapped, Unicode, atomic, and scrolled body rows intact with padding 0
- test/integrations/pi/engine/workflows.test.ts > pinned Pi command and input workflows > matches the independently recorded upstream command, hidden-route, and settings manifests

```text
    {
      "id": "vitest-full-without-isolated",
      "command": "npx vitest run --exclude test/foundation/release/package-surface.test.ts --exclude test/foundation/release/session-resume.integration.test.ts --exclude test/foundation/release/package-install.integration.test.ts --exclude test/foundation/release/package-startup.integration.test.ts --exclude test/foundation/release/update-performance.integration.test.ts --exclude test/integrations/pi/tui-runtime/rendering-smoke.test.ts --exclude test/integrations/pi/tui-runtime/input-responsiveness-smoke.test.ts --exclude test/integrations/pi/tui-runtime/rendering-budgets.test.ts --exclude test/integrations/pi/tui-runtime/content-producer.test.ts --exclude test/integrations/pi/tui-runtime/rendering-producer.test.ts --exclude test/integrations/pi/tui-runtime/input-responsiveness-budgets.test.ts --exclude test/integrations/pi/tui-runtime/input-producer.test.ts --exclude test/repository-governance/validation-impact.test.ts --exclude test/repository-governance/naming-selection.test.ts --exclude test/foundation/launch-context/cutover.test.ts --exclude test/foundation/lifecycle/session-repository-context.test.ts --exclude test/repository-governance/code-documentation.test.ts --exclude test/foundation/release/release-state.test.ts --exclude test/foundation/release/release-gc.test.ts --exclude test/features/prompt-history/concurrency.integration.test.ts --exclude test/features/prompt-history/store.test.ts --exclude test/app/session-shell/command-message-parity.test.ts --exclude test/app/session-shell/command-outcome-parity.test.ts --exclude test/app/session-shell/session-shell.test.ts --exclude test/app/session-shell/session-shell-paste.test.ts --exclude test/app/session-shell/paste-executor.test.ts --exclude test/app/session-shell/clipboard-executor-lifecycle.test.ts --exclude test/app/session-shell/clipboard-packaged.test.ts --exclude test/integrations/pi/components/editor-text-paste.test.ts --exclude test/integrations/pi/engine/compaction-progress.integration.test.ts --exclude test/app/session-shell/prompt-history-controller.test.ts --exclude test/foundation/release/update-activation.test.ts --exclude test/foundation/release/update-predecessor.integration.test.ts --maxWorkers=2 --testTimeout=30000",
      "exitCode": 1,
      "durationMs": 447378,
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

### Full regression / Complete non-physical regression (windows-2025, node 22, core)

Failed step: Run complete non-physical validation shard

Failing tests:
- test/cli/package-message-parity.test.ts > independent pinned package command transcripts > matches both model aliases and operational errors at color level 0
- test/cli/package-message-parity.test.ts > independent pinned package command transcripts > matches both model aliases and operational errors at color level 1
- test/repository-governance/pi-modal-surface-inventory.test.ts > pinned Pi modal transition graph > maps every nested node, transition, specialized controller, and restoration target
- test/repository-governance/pi-parity-evidence.test.ts > Pi parity machine-readable evidence > classifies the failed candidate fixtures as regression evidence
- test/repository-governance/pinned-pi-source-ledger.test.ts > pinned Pi source ledger governance > accepts the complete independently verified pinned ledger
- test/repository-governance/publication-client.test.ts > publication failure reporting > summarizes a failed publication in the result job before the unchanged outcome requirement
- test/repository-governance/validation-tier.test.ts > validation tier planning > serializes smoke and full rendering evidence outside the fast worker pool
- test/features/owned-ui/herdr-reporter.test.ts > endpoint-ready fenced Core reporting > promotes the newest ready successor after a bounded predecessor write settles
- test/features/owned-ui/herdr-reporter.test.ts > endpoint-ready fenced Core reporting > retains legacy publication lineage and refuses a later legacy reservation
- test/integrations/pi/components/editor-autocomplete-placement.test.ts > above-prompt autocomplete (history=false) > keeps wrapped, Unicode, atomic, and scrolled body rows intact with padding 0
- test/integrations/pi/engine/workflows.test.ts > pinned Pi command and input workflows > matches the independently recorded upstream command, hidden-route, and settings manifests

```text
    {
      "id": "vitest-full-without-isolated",
      "command": "npx vitest run --exclude test/foundation/release/package-surface.test.ts --exclude test/foundation/release/session-resume.integration.test.ts --exclude test/foundation/release/package-install.integration.test.ts --exclude test/foundation/release/package-startup.integration.test.ts --exclude test/foundation/release/update-performance.integration.test.ts --exclude test/integrations/pi/tui-runtime/rendering-smoke.test.ts --exclude test/integrations/pi/tui-runtime/input-responsiveness-smoke.test.ts --exclude test/integrations/pi/tui-runtime/rendering-budgets.test.ts --exclude test/integrations/pi/tui-runtime/content-producer.test.ts --exclude test/integrations/pi/tui-runtime/rendering-producer.test.ts --exclude test/integrations/pi/tui-runtime/input-responsiveness-budgets.test.ts --exclude test/integrations/pi/tui-runtime/input-producer.test.ts --exclude test/repository-governance/validation-impact.test.ts --exclude test/repository-governance/naming-selection.test.ts --exclude test/foundation/launch-context/cutover.test.ts --exclude test/foundation/lifecycle/session-repository-context.test.ts --exclude test/repository-governance/code-documentation.test.ts --exclude test/foundation/release/release-state.test.ts --exclude test/foundation/release/release-gc.test.ts --exclude test/features/prompt-history/concurrency.integration.test.ts --exclude test/features/prompt-history/store.test.ts --exclude test/app/session-shell/command-message-parity.test.ts --exclude test/app/session-shell/command-outcome-parity.test.ts --exclude test/app/session-shell/session-shell.test.ts --exclude test/app/session-shell/session-shell-paste.test.ts --exclude test/app/session-shell/paste-executor.test.ts --exclude test/app/session-shell/clipboard-executor-lifecycle.test.ts --exclude test/app/session-shell/clipboard-packaged.test.ts --exclude test/integrations/pi/components/editor-text-paste.test.ts --exclude test/integrations/pi/engine/compaction-progress.integration.test.ts --exclude test/app/session-shell/prompt-history-controller.test.ts --exclude test/foundation/release/update-activation.test.ts --exclude test/foundation/release/update-predecessor.integration.test.ts --maxWorkers=2 --testTimeout=30000",
      "exitCode": 1,
      "durationMs": 507057,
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

### Full regression / Complete non-physical regression (windows-2025, node 22)

Failed step: Reconstruct the Windows lane from every shard

```text
SHA256 digest of downloaded artifact is cf65530d9da14e1ad46acef1ca7b6a5c52768081dfe90f9d658fd6911e6f1062
Artifact download completed successfully.
SHA256 digest of downloaded artifact is 21087109761ba3699ab9bf2c59a5586a95d11c899e8686144b19b35df59ce308
Artifact download completed successfully.
SHA256 digest of downloaded artifact is a7b65f6b684a49f4ec11b654a26180625f781b5303ecb13d28d7a198eb057382
Artifact download completed successfully.
SHA256 digest of downloaded artifact is 1da16a61c47fc36579cdc09eca4d5f622efc46e043f3b00735783828fb6c5f03
Artifact download completed successfully.
SHA256 digest of downloaded artifact is f791158693909206ad99106f27aa457c870b6edeb7ce2754e2206de9a87ca3a1
Artifact download completed successfully.
Total of 5 artifact(s) downloaded
Download artifact has finished successfully
##[group]Run mkdir -p .artifacts/validation/full-shards
mkdir -p .artifacts/validation/full-shards
if [ -d .artifacts/full-regression-downloads ]; then
  while IFS= read -r -d '' path; do
    target=".artifacts/validation/full-shards/$(basename "$path")"
    test ! -e "$target"
    cp "$path" "$target"
  done < <(find .artifacts/full-regression-downloads -type f -path '*/full-shards/*.json' -print0)
fi
shell: /usr/bin/bash --noprofile --norc -e -o pipefail {0}
env:
  FULL_SOURCE: c552aa8174d48d08a68a237a6944fc0cf2d5f320
##[endgroup]
##[group]Run node scripts/release/full-regression-evidence.mjs --merge-shards
node scripts/release/full-regression-evidence.mjs --merge-shards
shell: /usr/bin/bash -e {0}
env:
  FULL_SOURCE: c552aa8174d48d08a68a237a6944fc0cf2d5f320
  FULL_LANE: windows-2025-node22
##[endgroup]
file:///home/runner/work/a1/a1/scripts/release/full-regression-evidence.mjs:79
    if (result.passed !== true || !Array.isArray(result.outcomes) || result.outcomes.some(outcome => outcome.exitCode !== 0)) throw new Error(`complete-regression shard ${shard} did not succeed`);
                                                                                                                                    ^
Error: complete-regression shard core did not succeed
    at mergeFullShards (file:///home/runner/work/a1/a1/scripts/release/full-regression-evidence.mjs:79:133)
    at file:///home/runner/work/a1/a1/scripts/release/full-regression-evidence.mjs:161:20
Node.js v24.22.3
##[error]Process completed with exit code 1.
```

### Full regression / Complete non-physical regression (windows-2025, node 24)

Failed step: Reconstruct the Windows lane from every shard

```text
SHA256 digest of downloaded artifact is e66edc45caf24c56277be4adfaf200bf89a3e5bf1b3c2a22d245fe9f3d0dcfda
Artifact download completed successfully.
SHA256 digest of downloaded artifact is 3f764ae38dc3614f2ddf05ec388ed0d59f4a730b91a624c9903ea0154200647c
Artifact download completed successfully.
SHA256 digest of downloaded artifact is 964a65c8a1d2f2638406b5d5214c5c55013b5c5096644d6a6bd2f463ec8aca6b
Artifact download completed successfully.
SHA256 digest of downloaded artifact is fe10e6032cf81fe89187add98a824df26730bbce3848e5e4b637afd1389e8a9b
Artifact download completed successfully.
SHA256 digest of downloaded artifact is bdabc29b7c46b6c612e539266452c95c46ab2c534f53c768aedb9f94b02e1bc9
Artifact download completed successfully.
Total of 5 artifact(s) downloaded
Download artifact has finished successfully
##[group]Run mkdir -p .artifacts/validation/full-shards
mkdir -p .artifacts/validation/full-shards
if [ -d .artifacts/full-regression-downloads ]; then
  while IFS= read -r -d '' path; do
    target=".artifacts/validation/full-shards/$(basename "$path")"
    test ! -e "$target"
    cp "$path" "$target"
  done < <(find .artifacts/full-regression-downloads -type f -path '*/full-shards/*.json' -print0)
fi
shell: /usr/bin/bash --noprofile --norc -e -o pipefail {0}
env:
  FULL_SOURCE: c552aa8174d48d08a68a237a6944fc0cf2d5f320
##[endgroup]
##[group]Run node scripts/release/full-regression-evidence.mjs --merge-shards
node scripts/release/full-regression-evidence.mjs --merge-shards
shell: /usr/bin/bash -e {0}
env:
  FULL_SOURCE: c552aa8174d48d08a68a237a6944fc0cf2d5f320
  FULL_LANE: windows-2025-node24
##[endgroup]
file:///home/runner/work/a1/a1/scripts/release/full-regression-evidence.mjs:79
    if (result.passed !== true || !Array.isArray(result.outcomes) || result.outcomes.some(outcome => outcome.exitCode !== 0)) throw new Error(`complete-regression shard ${shard} did not succeed`);
                                                                                                                                    ^
Error: complete-regression shard core did not succeed
    at mergeFullShards (file:///home/runner/work/a1/a1/scripts/release/full-regression-evidence.mjs:79:133)
    at file:///home/runner/work/a1/a1/scripts/release/full-regression-evidence.mjs:161:20
Node.js v24.22.3
##[error]Process completed with exit code 1.
```

### Merges since the last green night (21ee04d)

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
