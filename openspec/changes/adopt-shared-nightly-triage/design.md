# Design

## Context

- `nightly-regression-triage.yml` ran `scripts/release/propose-regression-fix.mjs` after every completed Full regression run on `develop` and every scheduled Publish run. It read lane artifacts, listed failed commands with their test files, judged the startup budget over three runs, and opened or refreshed `fix/nightly-regression-<date>` with an OpenSpec scaffold and a `regression-provenance.json` record.
- `ci.yml` checked out the base's `scripts/release/pr-full-regression.mjs` to decide whether a pull request was such a repair and, if so, ran the complete regression inside the pull request and verified it in the required aggregate.
- The shared `nightly-triage.yml` in `timurproko/MyWorkflows` already serves the other repositories: one draft `fix/nightly-<date>` pull request labelled `nightly-failure` with an OpenSpec scaffold, failed jobs and steps with a log tail, failing test names from Node test output, the merges since the last green scheduled run, a later failure as a comment and a "green again" note. Its runner recovery job reruns a run whose failed jobs never got a hosted runner.
- On 2026-12-27 and 2026-12-31 the macOS 15 Node 24 job was cancelled after 15 minutes with no steps, and `Complete regression required` then failed with incomplete evidence. No test failed.

## Goals / Non-Goals

**Goals:** one nightly triage path, shared with the other repositories; automatic recovery from runner outages on the nightly Full regression; the startup budget still judged over three nights; a1's suites and lanes unchanged.

**Non-Goals:** changing Full regression shards, lanes, the gate or its evidence; changing the schedules; retrying publication; a1-only triage options.

## Decisions

### 1. A thin caller, trusted like the delivery caller

`nightly-triage.yml` only forwards the run id and the delivery bot's credentials to `timurproko/MyWorkflows/.github/workflows/nightly-triage.yml@main`, as `delivery.yml` does for delivery. The governance inventory recognises it as `shared-nightly-triage-workflow` only while it runs no steps of its own, and the pinned-reference rule lists it beside the delivery reference. The job grants what both shared jobs need: `actions: write` and `checks: read` for runner recovery, `issues: write` and `pull-requests: write` for the draft pull request. The inventory now records `issues` permissions so that grant is visible to drift checks.

### 2. Runner recovery only where a rerun is safe

`ignore_jobs: Complete regression required` lets recovery judge the lanes instead of the gate. `rerun: all` keeps the gate's rule that every lane comes from the same attempt. `max_attempt` is 3 only for a scheduled Full regression run; Publish runs keep the rule that package publication never retries automatically, and a hand-dispatched triage leaves the rerun to the person.

### 3. Remove the second path

The repair-branch selection of PR-attached Full regression existed only for `fix/nightly-regression-*` branches created by a1's triage. With the shared triage those branches no longer exist, so the selection, its base-policy checkout, its artifact and its aggregate step are removed. A nightly fix pull request gets ordinary Development validation, and the next nightly proves the fix. A manual Full regression dispatch stays available for diagnosis.

### 4. Startup budget through the shared trend hook

`scripts/release/startup-budget-trend.mjs` stays as a1's judge: for each Windows lane, profile and launch kind it compares the current and two previous runs' startup evidence with the budget and reports a regression only when all three overran. The shared triage runs it through its trend hook and reports a persistent overrun as a failure.

The caller sets `trend_command: node scripts/release/startup-budget-trend.mjs`, `trend_artifacts: "*-package"` and `trend_runs: 3`. The triage downloads the matching artifacts of this run and of the two completed runs of the same workflow on `develop` before it into a folder with an `index.json`, newest first, and appends the folder's path to the command. The script needs only Node's built-in modules, so no install step comes first.

- One pattern serves both workflows and a hand-dispatched triage, which cannot tell them apart: the Full regression package lanes (`full-regression-<source>-<run>-<attempt>-<os>-node<n>-package`) and the Publish package shards (`release-validation-<version>-<platform>-shard-package`) are the only artifacts of either workflow ending in `-package`, and each holds its Windows lane's `startup-<lane>.json`. A wider Publish pattern would also catch the reconstructed lane artifact, a byte-for-byte copy, and the 4.6 MB `release-package-<version>`.
- A recovered Full regression run keeps its earlier attempts' artifacts, so the judge reads each lane's file from the highest attempt in the artifact name.
- Exit 0 is no finding, exit 1 prints the finding's Markdown, and exit 2 means it could not judge, such as two evidence files for one lane from one attempt; the shared triage reports that as no verdict.
- A run that uploaded no matching artifact counts as a missing sample, which the verdict treats as insufficient, never as an overrun.

Checked on the three scheduled Full regression runs and three scheduled Publish runs of 2026-12-29 to 2026-12-31 on `develop`: both windows read "startup: within budget".

## Risks / Trade-offs

- The shared triage reports failed jobs, failed steps and a log tail, and names failing tests only from Node test output; a1's Vitest test names and lanes that never got a runner appear once the shared triage learns them.
- One open fix pull request collects later failures as comments instead of one pull request per failed scope set.
- A nightly fix no longer runs the complete regression inside its pull request; the next scheduled run is its proof.
- Triage covers scheduled runs only; a hand-dispatched Full regression is triaged by dispatching the triage with its run id.
- The shared triage tracks MyWorkflows' `main`, like delivery; a change there reaches a1 on the next nightly without a pull request here.

## Migration

The old workflow file is removed in the same change, so only one triage runs after merge. Open `fix/nightly-regression-*` pull requests, if any, are closed by hand when their failure no longer happens on `develop`.
