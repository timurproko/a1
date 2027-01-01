# Design

## Context

Opened by nightly triage from the completed run's latest attempt. The workflow did not edit the default branch.

## Decisions

- To be written once the cause is known: what failed, why, and the smallest safe fix.

## Evidence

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
