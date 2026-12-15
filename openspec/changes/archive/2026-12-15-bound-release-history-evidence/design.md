# Design

## Context

See proposal.md for motivation. `publication-client.mjs:run` uses synchronous `execFileSync` with captured stdout, inherited stderr, and Node's default 1 MiB output limit. `createReleaseRuntime` currently uses that boundary for both mandatory release operations and optional changelog history reads. The resolver fetches entire GitHub commit resources, including up to 300 patch records, even though proof uses only commit identity, tree, message, actors, timestamps, and parents.

Read-only reproduction against `a9f3ec5db49a9f5c49e69e5a043e3cc26802bc35` returned 1,285,537 bytes with a larger buffer; the default-buffer call failed with `ENOBUFS`. A `gh api --jq` projection preserving all verification fields returned 12,122 bytes and succeeded with the default buffer. This reproduces the buffering failure behind the reported intermittent pipe noise; the diagnostic itself was not emitted on every reproduction.

The current candidate's Windows Node 22 core failure is independent: run 49342850572, job 151844615632 failed at `test/composition/pi-compatible-colors.integration.test.ts:144`, where `syncFixtureColors` returned zero applied targets. Its catch and false-result paths do not identify which timeout, stale capture, validation refusal, or API failure occurred. The previous candidate's Node 24 core failure was a different assertion in `test/features/owned-ui/herdr-reporter.test.ts:249`. Neither log proves a common root cause or a harmless flake.

## Goals / Non-Goals

**Goals:** Avoid unnecessary large subprocess stdout for historical evidence, contain raw optional-query diagnostics, bound each optional read, and retain every current provenance and mandatory release check.

**Non-Goals:** Increasing global publication buffers, ignoring all stderr, retrying GitHub queries or failed workflows, weakening equivalence checks, changing the count-summary wording, changing current draft notes by running a release, or repairing unrelated Windows integration tests in this PR.

## Decisions

1. Project only commit metadata using GitHub CLI's built-in `--jq` before stdout is buffered by Node. Preserve top-level `sha`; `commit.tree.sha`, `commit.message`, author and committer names/emails/dates; and ordered parent SHAs. Exclude file patches, stats, and optional signature payloads. Keep endpoint arguments stable where possible so existing fake GitHub fixtures remain useful. Parsing the full response in Node is too late to prevent the buffer failure, and raising the buffer alone merely moves the failure threshold.
2. In `createReleaseRuntime`, supply a dedicated history-query function to `collectReleaseChanges` that captures stdout and stderr, sets a 30-second per-command timeout, and caps each output stream at 16 MiB. Leave the existing mandatory `gh` function and shared publication runner defaults unchanged. Repository identity inside history collection remains mandatory and must still throw when unavailable. Capturing optional stderr contains broken-pipe or transport noise; fixed enrichment failure handling and the existing count warning remain the user-facing result.
3. Keep all validation of projected evidence inside the existing resolver. Missing or malformed fields must still fail proof; projection is transport reduction, not alternate provenance. Preserve caches, parent-equivalence mapping, exact association preference, duplicate handling, and safe fallback entries.
4. Add focused tests for the actual projection argument and all retained proof fields, a synthetic commit containing over 1 MiB of irrelevant patches, bounded quiet runtime invocation, timeout/overflow/raw-error fallback, and unchanged mandatory failures. Exercise projection semantics rather than merely returning prefiltered mock data; use the installed GitHub CLI's local jq evaluation against a disposable local HTTP fixture if needed, never GitHub or production credentials. Keep fixtures and logs inside task-owned scratch. Retain the existing proof-rejection matrix and single-warning assertions.
5. Update the runbook to explain that optional history uses compact metadata and captured bounded failures. Report the Windows failure separately and leave candidate publication blocked rather than hiding or reclassifying it.

## Risks / Trade-offs

- Projection accidentally drops a proof field → assert the full retained shape and rerun the existing identity/tree/message/parent refusal matrix.
- Optional metadata still exceeds its bound or hangs → use the unchanged counted commit fallback with no raw subprocess diagnostics; do not retry or remove the bound.
- Captured stderr hides useful optional diagnostics → preserve the safe summary and local SHA-linked changelog entries; mandatory release operations retain their existing error reporting.
- A test fixture bypasses actual jq semantics → include a deterministic projected-output regression, not only command-shape assertions.

## Migration Plan

No package, data, or GitHub configuration migration is required. Ship source, focused tests, documentation, and the spec together. Revert these changes to restore previous transport behavior without altering release artifacts. Do not start or rerun candidate validation as part of implementation.
