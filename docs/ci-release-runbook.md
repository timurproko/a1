# CI and release operations

GitHub Actions is the only automation platform. Three refs are protected:

| Ref | Protection | Produced by |
| --- | --- | --- |
| `develop` | `Development validation required` on every pull request; the same aggregate validates the integrated head on push | `.github/workflows/ci.yml` |
| `master` | cannot be deleted or force-updated | stable publication |
| `refs/tags/v*` | cannot be moved; only the release-automation App may delete an unconsumed tag | native **Publish release** |

`.github/workflows/publish.yml` is the only npm publisher. A push publishes neither
channel. It starts at `03:17 UTC` for nightly development verification or as a
trusted reusable workflow: `npm run develop` dispatches `develop.yml`, the stable
release command dispatches `release-candidate.yml` to validate the prepared source
without publishing, and native **Publish release** on the prepared draft runs
`release.yml`, which publishes.
The maintainer never opens Actions or re-enters the version.

npm trusted publishing binds authorization to the exact workflow filename of the
*calling* workflow, not the reusable `publish.yml` it calls. Both `@timurproko/a1` and
`@timurproko/a1-install` must therefore list each caller as a trusted publisher on
npmjs.com, with repository `timurproko/a1` and environment `npm-publish`:

| Trusted publisher workflow | Publishes |
| --- | --- |
| `release.yml` | stable `latest` after native **Publish release** |
| `develop.yml` | numbered previews from `npm run develop` |
| `publish.yml` | nightly `next` from its own schedule |

Before native stable publication, both package settings must show `release.yml`, and the
draft's bound source must contain `.github/workflows/release.yml`; reprepare any draft
bound to an older source rather than publishing it. Both packages should list exactly
these active caller identities; obsolete trusted-publisher entries should be removed.
No npm token is used: before either upload, the publish job requires npm >= 11.5.1
and completes the trusted-publishing token exchange for both packages. A refusal fails there, before
anything is uploaded, and names the workflow and environment to register. When a
caller's path changes, update both packages before the next publication through it.

`.github/workflows/delivery.yml` forwards pull-request events to the shared delivery
workflow in `timurproko/MyWorkflows`. That workflow promotes a fully ticked draft,
finalizes its OpenSpec change in the same branch, publishes the `delivery / Delivery check`,
refreshes ready pull requests after `develop` advances, and deletes a merged topic branch.
This repository holds no delivery policy of its own; its validation runs tests only and
waits for the finalized head the shared workflow records in the pull-request body.

`.github/workflows/review-labels.yml` separately forwards label, review, head/body/draft,
and check/status events to the shared MyWorkflows advisory reconciler. Its explicit
workflow producers are Development validation, Delivery, Full regression, Complete
regression implementation, and Stable candidate validation. The caller has only
contents, pull-requests, actions, checks, and statuses read permissions; the shared
workflow uses the existing delivery App credentials. It neither runs product tests
nor calls required delivery validation. Managed labels are advisory, not merge gates;
their behavior is defined by MyWorkflows rather than a local policy.

`.github/workflows/release-reopening-auto-merge.yml` is the only automation here that
merges a pull request, and only the verified release reopening pull request described
below. It runs trusted policy from `develop`, never checks out or executes a pull
request's code with its write token, and ignores every pull request whose head is not a
`chore/release-X.Y.Z-dev` branch. A merge made with the workflow `GITHUB_TOKEN` emits no
close event, so it deletes its own exact merged head and the Delivery workflow forwards
its successful run to the shared ready pull-request refresh.

`config/github-repository-governance.json` is the reviewed policy for repository
settings, Actions defaults, security capabilities, environments, labels, and workflow
authority. `.github/protection.json` declares this repository's branch/tag and
workflow-event protection overrides for the shared MyWorkflows protection tooling.
Its workflow-event declaration includes delivery, review labels, and release-reopening
with the full review/check/status event set; this is desired coverage, not proof that
GitHub's live Actions policy has been updated. Policy 16059 needs a separately
authorized update preserving release-reopening coverage. Develop ruleset strictness
is unchanged; any relaxation needs separate authorization after meaningful develop
push validation lands and is verified. No live settings are applied by adding a caller.
Inspection of the governance definition is read-only by default:

```sh
node scripts/governance/check-github-repository-governance.mjs --check
```

Applying reviewed mutable drift is a separate maintainer operation requiring
`--apply --confirm apply-a1-github-governance` and a matching post-apply read.
Secrets and external npm trusted-publisher configuration are capability checks, not
serialized credentials.

`develop` is where work lands. `master` records what npm `latest` serves and is an
effect of stable publication, not a trigger.

## Validation by trigger

| Trigger | Validation and outcome |
| --- | --- |
| Pull request into `develop` | Bounded PR-cadence validation; changed/new source documentation is checked once, rendering runs as `none`, `smoke`, or `full`, exhaustive owners are reported as deferred, and only a trusted-CI-created failed-Full-regression repair adds PR-attached complete regression |
| Push to `develop` | Exact pushed-head bounded validation across the complete before-to-head span; conservative non-PR owners, retained documentation-only/version-only exemptions, and `Development validation required`, without PR-only Full regression or publication |
| Manual Development validation dispatch | Event-isolated `Development validation diagnostic`, or the existing read-only published-pair diagnostic option; neither substitutes for push health |
| `npm run develop` | Preview package gates on Windows, Linux, and macOS; an existing numbered preview is an early successful no-op |
| Nightly at `03:17 UTC` | One full documentation review plus the complete non-physical suite on Windows, Linux, and macOS, every night |
| `npm run release -- ...` | Creates an editable source-bound draft (or refreshes the existing draft of that version bound to an older `develop`, regenerating its notes and removing duplicate drafts of that version), starts the complete stable suite on that source in `.github/workflows/release-candidate.yml`, prints its run link, waits, and prints the draft edit link only after validation passes |
| Native **Publish release** on the prepared draft | GitHub creates the source-bound tag; `.github/workflows/release.yml` requires the successful candidate run, adopts the package pair it validated (replacing only the packaged release-note resource when the note was edited), proves npm trust, publishes both packages to npm `latest`, and proposes one reopening-and-note PR that auto-merges after required CI; a failure before npm returns the Release to draft |
| `.github/workflows/release-tag-cleanup.yml` | When a stable Release is deleted, or on dispatch with a version (`gh workflow run release-tag-cleanup.yml -f version=X.Y.Z`): the release-automation App deletes the leftover `vX.Y.Z` tag only while no Release uses it and npm serves neither package; a published version's tag is permanent |
| `.github/workflows/full-regression.yml` | Additional on-demand complete regression without publication authority |
| `.github/workflows/pi-upstream-sync.yml` | Nightly at `03:23 UTC`: when npm publishes a newer Pi than the pin that no closed proposal skipped, proposes the upgrade as a draft pull request with the vendored copies that follow upstream merged, the kept copies reported with their upstream delta, the ledger, headers, inventories, public API and feature baselines, startup graph, and parity evidence regenerated, and the body in the ordinary delivery layout with its four implementation outcomes and one acceptance outcome generated, and posts a sync report comment carrying the version delta, changelog excerpt, every gate verdict (passed, failed, or blocked by conflict markers), and review item; every later run posts another comment and never edits the body; never merges and never replaces a proposal a human has continued |
| `.github/workflows/nightly-regression-triage.yml` | After every completed `Full regression` run on `develop` or scheduled `Publish` validation: judges the startup budget across the three most recent runs and, after a failure or a persistent overrun, opens `fix/nightly-regression-<date>` as a draft pull request in the ordinary delivery layout with its two implementation outcomes and one acceptance outcome generated, posts a triage comment carrying the failed commands per lane, their tests, a bounded log excerpt, and the `develop` commits since the last green run, and commits an OpenSpec fix scaffold, or refreshes the open candidate with the same failed scope set through another comment and design record; re-runs nothing, never writes `develop`, never merges |

## Impact-aware development validation

`scripts/release/select-validation-impact.mjs` is the shared PR, push, and diagnostic selector. It records the complete merge-base-to-head name-status diff, changed/new documentation inputs, rendering dependency reasons, conservative fallbacks, and the exact head SHA in a machine-readable artifact. An unavailable explicitly requested comparison base fails selection. Unknown operational inputs or classifier failure retain conservative ownership rather than silently dropping required work; rendering remains impact-selected.

Ordinary type, architecture, unit/contract, and dist checks always run for code changes. Changed-file documentation and rendering run as independent parallel jobs. Rendered shell/component changes select `smoke`; viewport, scheduler, terminal adapter, evidence harness, package identity, and selector changes select `full`; unrelated changes select `none`. The aggregate accepts a skipped modular job only when the current selector requested the skip.

Integration owners declare one cadence in `config/integration-owners.json`. Impact mode selects affected `pull-request` owners: a changed production path selects its coarse owner, a changed test selects its owner, and a changed file under `test/support/` or `test/fixtures/` selects the owners of the retained tests that import it directly or through other support files (the selection lists those tests as its `shared-support` reason). A support file that no retained test imports, or a test tree the scanner cannot read, falls back to every owner the shared rule declares and records `shared-support-declared`; an invalidator, unknown operational path, develop pushes, or manual Development dispatch selects every `pull-request` owner. The modular matrix itself is derived from the selection by `scripts/release/validation-matrix.mjs`, so inactive jobs are not scheduled at all rather than checking out and exiting early. `exhaustive` owners are never silently skipped or reported as passed: impact and aggregate evidence list them as cadence-deferred, and malformed cadence blocks selection. Full regression and nightly/stable release still execute both cadence classes. PR-attached Full regression is selected only when base policy verifies an `openspec-ci` App-authored candidate, its generated repair identity, and every qualifying failed Full regression source field in `regression-provenance.json` against GitHub's read-only workflow-run record. Release/publishing, shared-support, prerequisite, build, validation-authority, unknown-path, label, Publish-only repair, and successful-run persistent-overrun changes retain bounded ordinary validation. Planning-only generated repair drafts remain exempt; eligible implementation drafts receive native lane feedback without integration authority.

The real three-release `update-predecessor` scenario is exhaustive because its fresh npm installations and private-prefix protected replacements dominate recent PR critical paths, and `update-performance` is exhaustive because its assertion is wall-clock timing on a shared runner. On Windows the predecessor owner requires the newest published updater to replace and activate the exact candidate with A1 under a user-style prefix and npm beside a separate Node installation; it separately proves the declared `0.2.2` official-installer context bridge without relabeling that immutable build as direct-update capable. The update path's deterministic contracts stay on pull requests through `pi-release-resume` and `package-contracts`, including preflight ordering, installer npm-context delegation, failure containment, lifecycle, recovery, materialization, warmup, package, and update behavior. This permits a real published-history incompatibility or update slowdown to reach `develop` before the next exhaustive run detects it, but nightly and stable publication remain blocked by the exhaustive predecessor outcome. `.github/workflows/full-regression.yml` runs every night at `02:47 UTC` against the `develop` tip with every owner and enforced budgets, independent of publication, so such a regression shows as a failed Full regression run the next morning; nightly publication's own complete validation still blocks publication. For diagnosis on any other candidate, dispatch standalone Full regression; labels and high-risk release/update impact do not add it to PR checks or change owner cadence.

Development outcomes report each owner/scope invocation separately while sharing authenticated build/package preparation. The aggregate reports setup, scope, job, aggregate-processing, total runner, and runner-critical-path durations. The acceptance targets are at most eight minutes of runner critical path and five minutes for one PR-required scope; an over-target result remains unmet without retries, timeout increases, workload reduction, or mutable installation caches. Hosted queue time is reported separately when available and is not counted as test execution.

Candidate-packing Development lanes build the pure-JavaScript product once per lane with `npm run build` and record the build receipt; there is no native artifact to build, cache, restore, or certify.

Inspect local committed and worktree impact without running tests:

```sh
npm run select:validation-impact -- --include-worktree
```

Check documentation only for modified, added, copied, and renamed-to policy files:

```sh
npm run check:code-documentation:changed
```

Run the explicit complete documentation review used by nightly and complete regression:

```sh
npm run check:code-documentation
```

Rendering evidence captures each selected producer/mode/workload matrix once and reuses it for semantic, paint, parity, and damage assertions. A deliberate second `streamed-prose` capture remains only for determinism. Workflow summaries separate repository-gate timing from runner setup; wall-clock values diagnose runner/cache variance, while selected scopes, matrix captures, producer launches, documentation file counts, and full-scan counts are structural gates.

Develop pushes have no path filters and check out the immutable event SHA, not a later moving branch tip; comparison includes all commits since the push's before SHA. Their required aggregate executes even though PR-only Full regression jobs are skipped, and still rejects stale heads and missing, failed, cancelled, or unexpectedly skipped selected outcomes. Documentation-only and version-only exemptions remain explicit, and exhaustive owners remain deferred. Event-qualified concurrency keeps dispatch from cancelling or displacing push validation while retaining cancellation of superseded same-event runs.

After merge, inspect the actual Development validation run for event `push`, branch `develop`, exact integrated SHA, and an executed `Development validation required` job. Base-health reflects only that current default head: older PR/manual success is not evidence, and pending, missing, failing, or unknown must be reported honestly. Pre-merge regression fixtures cannot prove hosted execution. This bounded post-merge check does not change PR draft/finalization readiness, trusted-base PR Full regression, owner cadences, permissions, timeouts, budgets, or preview/stable publication and exact-source candidate gates. GitHub-suppressed events remain missing evidence rather than a reason to dispatch a replacement diagnostic.

## Resource-sensitive fast validation

The authoritative fast-tier declaration identifies tests that repeatedly create temporary repositories, launch child processes, or mutate release and update state. The planner removes those files from the parallel remainder and runs them exactly once in one serial `vitest-fast-resource-sensitive` process with file parallelism disabled, on an isolated runner that no other partition shares. One process instead of one per file removes about twenty cold starts from the partition; each file still gets a fresh module context. Pull-request, development-package, and complete release plans use the same partition on every platform.

The partition runs under an explicit `--testTimeout=30000`, the same hang bound the other explicit fast-tier invocations use. That bound is a hang detector, not a performance gate: shared Windows runners vary by a factor of two or more for identical work, and a fixed five-second wall-clock limit failed passing suites on runner noise. Per-test durations remain in the reporter evidence; `scripts/release/report-resource-sensitive-validation.mjs` records repeated executions and lists every test body above five seconds under `slowTests` so a real slowdown is visible without failing the pull request. A failure is still not retried or converted to success, and the bound is not raised to create margin.

Inspect the partition without running tests:

```sh
node scripts/release/run-validation-tier.mjs fast --plan
```

Record three focused serialized executions without running the complete fast tier:

```sh
node scripts/release/report-resource-sensitive-validation.mjs --repeats 3 --output .artifacts/validation/resource-sensitive-focused.json
```

## Pull request integration

`Development validation required` remains the merge gate for every pull request. A trusted base-controlled selector binds current PR metadata, merge base, exact head, target, paths (including renamed-from and deleted repair history), and selection identity. When selected, the same PR run calls `.github/workflows/full-regression-shared.yml` and requires Windows 2025 Node 22/24, Ubuntu 24.04 Node 24, and macOS 15 Node 24 plus their exact-run outcome envelopes. Failed, cancelled, missing, stale, mismatched, or unexpectedly skipped work blocks the stable aggregate. Standalone `.github/workflows/full-regression.yml` retains its name, schedule, dispatch, non-cancelling behavior, and non-publishing authority; its result cannot substitute for selected PR evidence.

For applicable code changes, it requires the dedicated Defender-enabled exact-package startup lane on Windows Node 22. Development validation (including manual dispatch) does not schedule a Windows Node 24 startup lane. The Node 22 lane retains the complete package-install, image preparation/package, and durable-history checks plus startup evidence artifacts. A missing, cancelled, failed, or unexpectedly skipped required startup result still blocks the aggregate; documentation-only, version-only, and draft exemptions are unchanged.

| Startup runtime | Development validation (PR, push, or manual) | Development preview (`npm run develop`) | Nightly publication and stable candidate validation | Manual Full regression |
| --- | --- | --- | --- | --- |
| Windows Node 22 | Required for applicable changes | Not scheduled | Retained | Retained |
| Windows Node 24 | Not scheduled | Retained | Retained | Retained |

Each selected startup lane runs the package-install scenarios once: a failed budget remains failed and is never retried to obtain a warmed result. The budgets are the ones the `a1-shell` capability declares (2 seconds after an update and on a warm launch, 2.5 seconds on a restart-equivalent launch); development validation, development previews, nightly publication, and Full regression record an overrun as a warning and are judged by the three-run persistent-overrun verdict, while stable candidate validation fails on it (see `STARTUP_BUDGET_ENFORCEMENT` in [validation](validation.md)). The publication lane set comes from `scripts/release/publication-validation-matrix.mjs`: a numbered preview validates on the Windows, Linux, and macOS Node 24 lanes, and nightly covers the same head on Windows Node 22 within a day. Node 24 runtime support, other PR jobs, Defender, and publication gates are unchanged. Full validation retains every deferred startup, image, and history test through its existing suite owners.

The trade-off is delayed detection: a Node-24-specific regression can reach `develop` before nightly catches it, and the same is true for a real published-predecessor regression. A green bounded PR check does not certify Node 24 or real historical predecessor execution, and nightly failure still blocks its publication. For an unselected candidate or diagnosis, explicitly request the non-publishing standalone Full regression workflow for the desired branch or tag:

```sh
gh workflow run full-regression.yml --ref <branch-or-tag>
```

Record the run's resolved source SHA and package evidence; do not substitute an unrelated historical green run for current-head acceptance. This standalone run is a deliberate additional operation, not an automatic step for every PR and not selected PR authority.

Release reopening auto-merge arms squash auto-merge for the verified reopening pull
request while required validation is pending; branch protection prevents integration
until `Development validation required` succeeds. If validation finishes before
auto-merge can be armed and GitHub already reports the pull request clean, it
squash-merges only the validated head SHA. The reopening pull request is a
`chore/release-X.Y.Z-dev` PR opened by `openspec-ci[bot]` that modifies only the
three version declarations (base `<released>-dev`, head its patch successor `-dev`,
nothing else in the manifests) and adds exactly `docs/releases/<released>.md` equal
to the published stable Release body. Any other shape is left for a manual merge.

Every other pull request, documentation included, follows the shared delivery path:
a maintainer merges it or arms auto-merge on it. A docs-only change still runs the
lightweight generated-governance consistency checks, so archiving an inventoried
OpenSpec occurrence fails that pull request rather than a later code pull request.

## Numbered development previews

A merge or push to `develop` does not publish by itself. To request a deliberate
preview from any authorized checkout:

```sh
npm run develop
```

The command fetches authoritative `origin/develop`, resolves the unique merged pull
request associated with that exact commit through GitHub, and derives
`<major.minor.patch>-dev.<count>`, where the count is the first-parent commit count of
that commit. Pull request numbers follow opening order, not merge order, so a version
built from them could sort below an install from an earlier merge; the count rises with
every merge, so a later publication always sorts above an earlier one. The merged pull
request and the source commit are recorded in both published manifests as
`publication.pullRequest` and `publication.source`, which `a1 version` shows as
`0.2.7-dev.1218 (#828)` and `a1 update --develop 828` resolves. Previews published
before this change keep their `-dev.<pull-request>` versions and stay selectable by that
number. It first checks npm; if the immutable version
already exists for both the application and installer packages it reports that
version without dispatching package work. If either immutable artifact is missing,
it dispatches GitHub Actions, waits, and verifies both published versions. It never
builds or uploads npm bytes from the workstation.

While waiting, the command prints `[publication] version — run ID` once, followed
by an unindented full Actions log link. In an interactive terminal, each job keeps
one row: its dot, label, and available workflow-step counter update in place when
its state or counter changes, so yellow Running becomes green Passed without a
duplicate row. Rows omit the publication prefix,
with job names aligned after a fixed-width status field:

```text
[publication] 0.2.7-dev.1313 — run 43732033913
Full log: https://github.com/timurproko/a1/actions/runs/43732033913

  ● Running: Windows validation (Node 24) (2/6)
  ● Passed:  Linux validation (Node 24) (5/5)
  ● Failed:  macOS validation (Node 24) (3/5)
  ● Skipped: npm staging
```

The `(current/total)` counter counts the workflow steps GitHub currently returns,
including setup and teardown, not internal tests or elapsed time. Current is the
last step position reported running or completed (including skipped steps), or zero
before any step starts. Passed jobs show total/total; a failed job can also reach
total/total when all its steps have settled without implying success. Jobs with
unavailable, empty, or malformed step metadata and wholly skipped jobs omit the
counter. A long-running command within one step does not advance it. Counters
refresh independently for each job; unchanged snapshots remain silent.

Only the small dot is colored: yellow for running, green for passed, red for failed,
and gray for skipped. Labels and job names keep the terminal's default text color.
`NO_COLOR` and `FORCE_COLOR=0` use neutral dots while retaining interactive row
updates. Redirected output and dumb terminals use plain append-only transitions
without terminal controls. Interactive names are shortened to retain the counter
where space permits and fit the terminal width; the full log retains complete
identities. Unknown or very narrow dimensions,
a terminal resize, or more rows than fit on screen switch to append-only transitions
for the rest of that observation, avoiding unsafe cursor movement into unrelated
output. There is no spinner or continuous animation.
Unchanged snapshots, setup/teardown step details, derivative lane/result gates, and
never-started inactive-mode optional skips remain omitted. Previously started jobs
that become skipped and skipped npm staging remain visible. A final failure names
the primary lane or stage and bounded, deduplicated diagnostic messages; the full
log retains the complete detail. Every observer exit leaves exactly one blank line
between the last status row and subsequent output, including success, failure,
interruption, unavailable or malformed status, and local waiting errors. With no
visible jobs, the header's existing blank separator is reused. This applies to
live updates and append-only fallbacks alike. Job-status dots and failure-detail
asterisks share two leading spaces in every output mode.
A failure's plain heading keeps the existing `[develop]` prefix without a dot;
the unindented log link comes next, then a blank line and aligned asterisk
bullets for every detail, including diagnostics:

```text
[develop] Publication failed: 0.2.7-dev.1313 (run 43732033913)
Full log: https://github.com/timurproko/a1/actions/runs/43732033913

  * Published pair (win32-node24, windows-2025, 24) [failure]
  * Detailed failure evidence unavailable; see the full log.
  * Downstream lane/result checks also failed.
  * npm staging: success. Packages may already exist; inspect the registry before retrying.
  * Next: fix the failure, then rerun npm run develop after checking the run above.
```

If npm staging was skipped, it reports publication blocked before staging. Otherwise it warns that packages
may already exist, or that publication state is unknown, so inspect the run and
registry before retrying. Fix the cause before rerunning `npm run develop`.
Interrupting the local wait does not cancel the remote run. Interrupted waiting or
unavailable GitHub status reports an unknown remote outcome and keeps the log link.
The reason heading, remote-outcome guidance, and log link each start at the left
margin on separate lines:

```text
  ● Running: npm staging (10/12)

[develop] Stopped watching 0.2.7-dev.1333 (run 43925703803): GitHub status unavailable.
Remote outcome unknown; it may still be running. Check this run before starting another publication.
Full log: https://github.com/timurproko/a1/actions/runs/43925703803
```

Check that run before requesting another publication. On workflow success, the
same blank separator precedes `[workflow] passed; verifying npm packages.`;
the develop result or registry-verification error follows directly below at the
left margin. Workflow success alone never claims that registry publication is
complete. Stable-candidate validation retains its existing live job-list presentation.

Nightly resolves the same current `origin/develop` source. It runs one platform-independent full documentation review before the platform matrix, and the matrix records that prerequisite instead of repeating the scan four times. It always runs complete verification even if source has not changed. For a new number it packs once and
runs the suite against that final-version tarball before publication. For an
existing number it downloads both exact npm tarballs and runs package/update and
installer gates against those registry bytes; publication is then a successful
no-op. A new or missing installer artifact is dependency-free, packed once, and
validated on every publication platform before the publish job receives it.

Manual and nightly runs share one non-cancelling concurrency group. Their final
registry check is serialized, so overlapping requests can produce only one publish
and one successful existing-version no-op. A development publication moves npm's
internal `next` dist-tag and never moves `latest`.

Users install previews with public `develop` terminology:

```sh
npm x -y -- @timurproko/a1-install --develop
npm x -y -- @timurproko/a1-install --develop 107
npm x -y -- @timurproko/a1-install --develop 0.1.8-dev.107
a1 update --develop                     # update an existing installation
a1 update --develop 107                 # numbered preview
a1 update --develop 0.1.8-dev.107       # exact full preview version
```

The former `a1 update:<selector>` commands are removed without compatibility
aliases or redirects. Unsupported forms exit quietly without registry or runtime
work.

## Automatic publication-command dependency setup

`npm run develop` and valid `npm run release -- <target>` invocations establish local
dependency readiness before importing publication modules. The shared read-only doctor
inspection detects missing/stale direct packages and missing declared entry files;
an offline npm tree inspection also detects invalid/missing transitive dependencies.
This is an observable readiness check, not a hash scan of every installed file.
A healthy checkout performs no install or registry request for setup.

If repair is needed, the command explains why and runs the existing lockfile's
`npm ci --include=dev --no-audit --no-fund` in that checkout. This is an ordinary npm
installation with normal lifecycle scripts, including this repository's prepare/core
build, so the first repair may need network/registry access and take longer. Versions,
manifest declarations and lockfile pins are not rewritten. Git, gh, Node/npm versions
and authentication are not installed or changed. Doctor and ordinary builds remain
diagnostic-only; they do not automatically install anything. Invalid/missing release
targets remain mutation-free usage errors before dependency setup.

Repairs serialize through `.artifacts/publication-dependencies/repair.lock`, recheck
after acquiring ownership, and continue the original command only after installation
and another readiness check succeed. Waiting for another repair is bounded to three
minutes, dependency-tree queries to thirty seconds and an installation to ten minutes.
Cancel or failure prevents publication. Cancellation settles the owned npm process
tree before releasing its lock; uncertain settlement retains the lock and reports
that fact. Inspect any retained/busy lock and the installer before manual recovery;
there is no automatic lock stealing. Avoid running a separate manual npm installation
concurrently with these commands. Another checkout has its own lock and dependencies.

Automatic repair refuses a linked/non-directory node_modules or linked setup directory
rather than risking a shared external dependency tree. Correct that checkout's ownership
or perform an intentional manual setup instead. An unreadable/out-of-sync lockfile,
failed installer or still-incomplete tree exits with a concise diagnostic, without
creating release artifacts or retrying publication. Once setup succeeds, all ordinary
source selection, release target validation, CI and human publication gates still apply.

## Cutting a stable release

From the repository root on clean `develop` matching `origin/develop`:

```sh
npm run release -- patch     # 0.1.8-dev -> 0.1.8
npm run release -- minor     # 0.1.8-dev -> 0.2.0
npm run release -- major     # 0.1.8-dev -> 1.0.0
npm run release -- 0.4.0     # prepare an exact stable target
```

A target is required: `npm run release` alone is a mutation-free usage error.
`patch` promotes the open prerelease, `0.1.8-dev -> 0.1.8`. `develop` must declare
exactly one open `x.y.z-dev` version; a stable or numbered version there is refused,
and the stable version is never committed to `develop`. The command reports its
source, stable target, and prospective reopening, creates or reuses an unpublished
draft GitHub Release, starts validation of its source, and shows the same compact
progress presentation as `npm run develop`: version/run heading, **Full log** link,
status dots, concise job names, and available step counters. Existing rows update in
place in a suitable terminal; redirected, narrow, or resized output falls back to
readable status changes without GitHub's repeated watch screens. Color opt-outs are
preserved. Existing develop output and dependency-repair diagnostics are unchanged.

Stable candidate validation automatically retries a proven hosted-runner allocation
failure only when every failed producer has an explicit empty step list and GitHub's
recognized runner-acquisition diagnostic. It waits 30 seconds before attempt two and
60 seconds before attempt three, then requests **failed jobs only** in the same run.
Successful lanes and the exact candidate package remain retained; required validation
and downstream result gates still have to pass. Test failures, ordinary cancellations,
missing or conflicting evidence, and unknown producers are not retried automatically.
Development and actual package publication do not gain automatic retries.

Recovery allows at most two automatic requests and never advances a run beyond attempt
three automatically. A persistent hosted-runner outage remains an infrastructure failure,
not a reason to remove macOS validation. After exhaustion, inspect runner availability
and the linked run before using GitHub Actions **Re-run failed jobs** manually. The CLI
waits up to five minutes for an accepted rerun's newer attempt; a refused/uncertain request
or unavailable acknowledgement reports an unknown remote outcome with the same run link,
without blindly repeating the request. The signed-in gh identity needs Actions rerun
permission; the CLI never broadens credentials or repository workflow permissions.
Avoid concurrent release commands: admission is rechecked after backoff, but GitHub has
no atomic conditional rerun to eliminate the final status-read/request race.

Restarting preparation first reuses a matching active or successful validation. Otherwise,
it inspects the newest failed candidate for the selected source and version: a proven
allocation-only failure reuses that run and its remaining allowance. An exhausted run is
also reused so restarting the command cannot reset the three-attempt ceiling. A newer
ordinary test failure is never replaced by recovery of an older allocation failure;
explicit preparation after an ordinary or unproven failure retains the existing fresh-run
behavior. A different develop head requires validation of that new exact source, not reuse
of an older candidate. After an interrupted or uncertain retry, inspect the linked run and
resume with the same release command; no background recovery runs after the CLI exits.

Only after validation succeeds does it print the draft editing URL, exactly once;
after a failure it prints the failed jobs and their reasons instead. Full-log URLs
have their own labelled line, and the draft-edit URL stands alone for easy copying.
Interrupted or unavailable observation reports an unknown remote outcome, not a
failed or successful validation. Validation keeps running, and rerunning the command
resumes waiting on the same matching run; the local observer never cancels it.
The maintainer never re-enters the version. The retired `--approve` form remains a
mutation-free usage error.

Illustrative output (run IDs and URLs are examples, not current validation evidence):

```text
[validation] 0.3.0 — run 123456
Full log: https://github.com/timurproko/a1/actions/runs/123456

  ● Passed:  Select trusted publication source (3/3)
  ● Running: Linux validation (Node 24) (5/17)
  ● Running: macOS validation (Node 24) (4/17)

[release] Validation passed. Edit the changelog, then choose Publish release:
https://github.com/timurproko/a1/releases/edit/untagged-example
```

The final action remains native **Publish release**; a green candidate run alone
publishes neither package.

1. **Prepare.** The command checks npm and the target tag, takes as its baseline the
   highest published, non-prerelease GitHub Release below the target whose tag on
   `origin` is in the source's first-parent history (local tags are ignored, so a tag
   left behind by a deleted Release cannot shorten the changelog; no such Release
   stops preparation), and enriches every later first-parent commit with a merged
   GitHub pull request when that attribution can be verified. Exact merge-SHA associations
   remain preferred. Historical attribution-cleanup rewrites can be recovered only from
   a unique squash-subject PR reference corroborated by the same tree, author/committer
   identities and dates, ordered parents (or already-proven parent equivalence), and a
   message differing only by recognized GitHub Copilot co-author lines and blank-line
   cleanup. Human attribution and other message content remain authoritative.
   Historical commit reads project only verification metadata inside `gh`, excluding
   file patches before subprocess output is buffered. Changelog enrichment commands
   capture stdout and stderr, with a 30-second timeout and a 16 MiB cap per captured
   stream. Optional evidence failures use the count summary below rather than raw
   subprocess or broken-pipe messages; repository identity and mandatory release
   checks still fail normally.
   Missing, unavailable, malformed, ambiguous, duplicate, or unproven PR attribution
   produces an entry using the local commit subject and actual SHA link instead of
   blocking draft creation or refresh. After history collection, one warning reports
   the total affected commit count rather than listing each commit and reason, for
   example: `[release] Warning: 98 commits lack verified PR attribution; using commit links in the changelog.`
   The count includes only fallback commits, not exact or recovered PR entries; one
   fallback uses singular wording, and zero produces no warning. Verified historical
   recovery messages remain unchanged. Unresolved maintenance commits remain visible
   too; no commit is silently omitted because enrichment failed.
   A subject PR number or matching title alone never grants provenance. Required
   release-state reads, source and baseline selection, version/tag/registry checks,
   exact-source validation, and human publication authorization are unchanged.
   It generates Pi-style Markdown beginning
   `## [version] - YYYY-MM-DD`, followed by applicable `### Breaking Changes`,
   `### New Features`, `### Added`, `### Changed`, and `### Fixed` sections. Explicit
   breaking changes always remain visible. Ordinary non-breaking `chore` pull requests
   and generated regression-triage repairs are omitted; a regression repair that proves
   a user-facing defect must use its actual `fix(scope)` title before merge. Pi proposals
   use `upgrade(pi)` and appear under Changed, while historical `chore(pi): upgrade`
   titles remain compatible. A range containing only filtered maintenance says that it
   has no user-facing changes. Preparation then creates one source-bound **draft GitHub
   Release**. It dispatches
   `release-candidate.yml`, which stamps the stable version, packs both packages with
   the generated note, and runs the complete stable suite on Windows, Linux, and macOS
   without publishing. A running or successful validation of the same source and
   version is reused. Unreadable local history, stale source, an existing tag, or
   existing npm versions stop without mutation.
2. **Edit.** When validation passes, open the printed Releases URL and edit the
   changelog. **Save draft** is optional and starts nothing.
3. **Publish.** Choose native **Publish release**. GitHub creates the tag at the bound
   source, and its `release.published` event starts `release.yml`. Trusted default-branch code requires the
   publisher to be a GitHub `User` with `write`, `maintain`, or `admin` permission,
   the Release and tag to match the bound source, both npm versions to be absent, and
   the candidate validation of that exact source and version to have succeeded. Apps,
   bots, pushed tags, and dispatch payloads grant no npm authority. It snapshots the
   published body and downloads the package pair that candidate run retained,
   requiring it to bind the same source commit, tree, version, and recorded
   integrity. An unchanged note publishes the validated bytes as they are; an edited
   note replaces only the packaged release-note resource, and every other entry, entry
   mode, and the installer are proven byte-identical. Nothing is rebuilt or
   revalidated. It then proves npm trusted publishing for both packages, publishes
   both to npm `latest` with provenance, verifies and exercises the published pair,
   uploads the asset, fast-forwards `master`, and creates or exactly reuses
   `chore/release-0.1.9-dev`. That PR's single commit changes only the application
   manifest, root lockfile, installer version, and exact `docs/releases/0.1.8.md`.
   Release reopening auto-merge re-verifies that exact content and squash-merges it
   once required CI passes on its current head. If any check fails it disables
   auto-merge; then let required CI pass and **merge it manually**.

Publishing before validation finishes is safe: publication fails before npm and the
Release returns to draft. Publish the draft again once validation has succeeded.

On first interactive launch of the matching stable package, bare A1 opens the
reviewed note once in its full-screen `What's New` route after higher-priority
startup prompts. Closing a successfully rendered screen acknowledges it per profile;
previews, downgrades, load/render failures, and exits before close do not. The full
packaged history remains available with `/changelog`, latest A1 release at the top
and oldest at the bottom. Installation and `a1 update` remain non-interactive.
`a1 pi` retains Pi's pinned oldest-first in-feed changelog so the latest release is
nearest the bottom, along with Pi's settings.

Conflicting or stale draft Releases are not overwritten; retire one explicitly before
preparing a replacement for an advanced source. Reopening automation reuses only one
exact open same-repository PR on current `develop`; closed, advanced, auto-merge-enabled,
extra-path, wrong-body, or ambiguous work is refused. An existing reopening branch
without that exact PR is preserved rather than overwritten. The local preparation
checkout is never committed, reset, or used to publish package bytes.

Candidate validation builds the product, stamps
the version, packs each package once, runs the complete stable suite against those
bytes on Windows, Linux, and macOS, and retains the pair for 30 days as
`release-package-<version>`. Stable publication skips the build and
validation lanes, adopts that retained pair, publishes both to npm `latest` with
provenance from the `npm-publish` environment, and exercises the exact published
installer/application pair in isolated prefixes on every release lane. Only after
those post-publication checks pass does it upload the Release asset and fast-forward
`master`. Uploads first use `a1-staging`, never `next` or `latest`. A separate trusted
promotion job moves the public tags only after every native lane passes fresh install,
predecessor upgrade, and non-interactive launcher checks. The real predecessor updater
is always attempted. One explicitly declared compatibility path handles the known
immutable Windows worker whose heartbeat sharing error terminates it before a result. The smoke fixture pins only
A1 tag discovery through a fixture-local npm bridge; all package installations still
use the real npm CLI and registry bytes. This lets stable smoke select the exact
candidate while `latest` still names its predecessor, without changing installer grammar.
The local `npm run develop` command reports an already-published preview only when both
exact package versions exist and both public `next` tags name that version. Staged-only,
partially present, or partially promoted pairs trigger the existing publication workflow,
with explicit recovery intent and the same live run link, job states, step counts, and final
outcome as a fresh publication. It verifies both exact versions and both public tags again
after workflow success. Interrupting observation leaves the remote run alive and prints its
link; check that run before starting another request.

Existing staged bytes repeat smoke and promotion rather than becoming an existence-only
no-op. If the public tag already names the candidate after partial recovery, smoke selects
the newest strictly older same-channel published predecessor.

Both packages' trusted publisher entries for the calling workflow and `npm-publish`
environment must enable **Allow npm dist-tag**. Promotion uses a fresh package-scoped
OIDC exchange and keeps tokens only in memory; missing permission fails closed, without
adding a long-lived npm secret or changing npm settings automatically. The installer tag
moves first; partial promotion fails completion and is reconciled on retry without
republishing bytes. A pushed tag does not publish npm packages; only native publication of the
prepared draft does. The published Release and tag are visible for the few minutes
publication takes.

If publication fails or is cancelled before either package reaches npm, the
`Return an unpublished Release to draft` job re-reads the registry and the run's npm
upload steps. When both packages are absent and no upload step ran, it returns the
Release to draft and deletes the unconsumed tag at the bound source using the
release-automation App, the only actor that may bypass the tag ruleset. It never
moves a tag, never deletes a tag at any other commit, and keeps both the Release and
tag once npm may have been reached. The shared `protect-release-tags` ruleset lists
that App (`openspec-ci`) as its single bypass actor.

Preparation refuses any target tag that already exists; publish the draft instead of
pushing a tag.

Rules that do not bend:

- **Never upload locally rebuilt bytes.** The publisher uploads the artifact the validation ran against and checks its digest before and after.
- **Never route around validation by rebuilding inside a publisher.** The publish job receives the packed artifact and does not install dependencies, build, or pack.
- **Never move a release tag.** A wrong tag is superseded by the next version, not repointed. Only an unconsumed tag whose packages are absent is deleted, by automation.

## When something fails

- **PR validation fails:** fix the code and push; do not mark a failed PR-cadence tier optional. If real predecessor history is needed, run Full regression rather than changing the exhaustive result into PR success.
- **Nightly startup budget overruns:** a single overrun on Full regression or nightly publication is a warning in the run summary, not a failure; the triage judges the key across the three most recent `develop` runs and opens a `package-startup` candidate only when all three overran. Stable candidate validation still fails on one overrun; rerun it with the measured phases in hand.
- **Nightly regression fails:** the triage workflow opens or refreshes a draft `fix/nightly-regression-<date>` pull request whose triage comment and change carry the evidence and whose `regression-provenance.json` binds the source run; start the fix there. Its body is the ordinary delivery layout with the two implementation outcomes, the acceptance outcome, and the triage key already generated: check each outcome as it completes, never rewrite the generated items, and let trusted readiness promote the all-checked draft like any other. A failed Full regression source created by `openspec-ci` selects PR-attached Full regression, while a Publish-only failure or successful-run persistent overrun retains ordinary PR validation. Reproduce from the listed tests or commands on the failed lane and fix without weakening assertions, budgets, timeouts, or coverage. Record focused implementation evidence and pre-finalization observations in the change, then require `Development validation required` and, when selected, PR-attached Full regression on the finalized exact head. Put final run/head/selection in Actions and handoff rather than making another evidence-recording commit. Standalone dispatch remains diagnostic; numbered-package nightly recovery is independent. A day whose failed scope set differs from every open candidate opens a new one. A Full regression dispatched on a candidate's own branch is that candidate's proof but never selected PR authority; its failures never open another candidate. A failure with no candidate means the triage workflow itself failed; read its run summary and dispatch it with the failed run id and `dry_run` off.
- **Nightly exhaustive predecessor validation fails:** treat the focused PR result as insufficient, keep publication blocked, and repair the incompatibility without reducing predecessor count, timeouts, or exact-package isolation.
- **Release reopening auto-merge fails:** leave the pull request open, inspect its exact
  changed-file classification, docs-sensitive inventory, and workflow permissions,
  and never broaden the allowlist to make one pull request pass.
- **Repository governance drifts:** run the read-only checker, review every reported
  path, and use the confirmed apply mode only for an accepted mutable policy change.
- **A Pi upgrade proposal needs a re-run:** the sync never force-pushes over `chore/pi-<version>` once it carries a commit the bot did not author; a scheduled re-run posts its fresh verdicts as another sync report comment headed with the version and date and never edits the description. The description is the ordinary delivery layout: check each generated implementation outcome as its work completes, including one the report shows nothing for, never rewrite the generated items, and let trusted readiness promote the all-checked draft like any other. To re-run the derived steps and gates on the reviewer's head, dispatch the workflow with `refresh` and the `version`; it checks out the proposal branch, skips bump, evaluation, install, and merge, and reports without pushing. A branch whose commits are all the bot's is recreated from `develop` as before.
- **A Pi version should not be adopted:** close its proposal pull request with the `pi-upgrade-skipped` label (declared in `config/github-repository-governance.json`) and say why in the closing comment; the next run proposes the newest unskipped version newer than the pin, or nothing, and names the skipped versions in its log. A proposal closed without the label is proposed again the next night. Dispatching the workflow with a `version` ignores skips, which is how a skipped version is reconsidered. To silence the schedule through a release window, set the repository variable `PI_UPGRADE_FREEZE_UNTIL` to a date (`2026-10-01`); scheduled runs exit before proposing until it passes, manual dispatches still run.
- **Nightly documentation review fails:** inspect the reported paths and rules, identify the introducing merge from the nightly interval, and repair the invariant before unrelated work proceeds.
- **Development publication fails:** inspect both package versions and digests, fix the cause, and rerun `npm run develop`; an npm version that already exists is verified and never overwritten. An uploaded candidate is not advertised by `next` until every published-pair check passes and promotion succeeds. A staged or partially promoted pair is recovery work, not a successful no-op; the command follows recovery with the ordinary live status display. A smoke failure writes sanitized stage, child outcome, and fixture-owned npm diagnostic tails to the usual published-installer artifact before removing its isolated prefixes.
- **Registry bytes are not ready:** exact-version metadata is not sufficient. Verification downloads both advertised HTTPS registry tarballs without redirects, streams SHA-512 and SHA-1 hashes, and requires both to match the validated artifacts. Each request has a 30-second timeout and each tarball a 64 MiB limit. A missing download or mismatched bytes keeps the pair unverified within the existing 180-attempt, ten-second ingestion polling allowance; it never rebuilds or republishes a package.
- **Registry verification times out:** a `has not propagated` failure after a successful `npm publish` means npm is still ingesting the upload; it warns that a provenance-signed package "may take a few minutes" and the publisher polls for ten minutes. Confirm the version and its shasum on `https://registry.npmjs.org/<name>/<version>`, then rerun the failed jobs: the final registry check finds the exact bytes, skips `npm publish`, and verification passes. A digest or tag mismatch is not a timeout and is never repaired by rerunning.
- **Draft preparation stops:** inspect the reported draft Release. Preparation may safely reuse an exact source-bound draft without overwriting edits, and reuses a running or successful validation of the same source and version. If `develop` advanced, retire the stale draft explicitly and prepare a new one from synchronized `develop`.
- **Candidate validation fails:** do not publish the draft. Fix the failure on `develop`, retire the draft, and prepare again; the new draft binds the new source. Publishing anyway fails before npm and returns the Release to draft.
- **Publication fails before npm:** the rollback job returns the Release to draft and deletes the unconsumed tag, so no manual tag cleanup is needed. Read the failed `Publish stable release` run, fix the cause (for example, wait for validation, undo a body edit made after publishing, rerun candidate validation when its retained package is missing or older than 30 days, or register the trusted publisher the npm preflight names), and choose **Publish release** again. If the rollback job itself failed, rerun it; never delete or move a tag by hand.
- **Publication fails after npm:** the Release and tag stay. Rerun the failed jobs of that same run: its retained candidate and digests make the final registry check an exact-byte no-op for any package already published. Any recovered reopening PR must contain only both next `-dev` version declarations and the exact approved `docs/releases/<released>.md`; it auto-merges after CI when it verifies, otherwise merge it by hand. Never republish immutable bytes. Never repeat stable publication for a published version.

## Local updater failure recovery

The updater retries atomic journal and recovery-launcher renames for up to two seconds
on Windows sharing violations without deleting the prior destination first. A failed
journal notification never abandons npm while it still owns launcher mutation. If npm
fails or activation fails before committing, settled recovery restores the prior-release
launcher set. A committed activation stays successful even if its journal write fails;
that bookkeeping failure warns, retains recovery authority, and never rolls back the
already active release. A guardian that has not settled retains ownership rather than
racing a second rollback. Preserve transaction and capsule evidence when diagnosing a
local failure; do not delete state as a launcher repair.

### Immutable Windows heartbeat failure

Published `0.2.7-dev.1307` contains the older recovery writer introduced by #265. A
transient `EPERM` while renaming `owner.json` rejects its unhandled heartbeat promise,
kills the detached worker, and leaves its parent waiting for a result that never arrives.
Hosted run `43761732019` captured that exact exception and exit 1 twice. The package
already staged as the candidate has the corrected atomic writer and caught heartbeat;
changing that candidate cannot retrofit the worker copied by an installed predecessor.

The published-pair smoke observes, without patching, only the legacy recovery entry
with SHA-256 `1afca5ea1e2b81c77367fb842e37e78ed35d3bd06b69ec8cd7421ffb7259b13d`.
Recovery requires a recorded failed worker exit, an owner-file sharing error, matching
transaction/capsule/package/target authority, matching copied worker bytes, and no
completed result. A timeout, different error, unknown worker, or unavailable authority
never enables this path. A recognized crash ends the wait promptly; the general update
deadline is five minutes. Each smoke phase is printed before waiting.

The harness retains the failed direct attempt, inventories and settles every fixture
writer, then invokes the exact published installer with `--repair` and the authenticated
capsule path on the same prefix, settings, and data. It does not delete user state or alter the predecessor package to force a pass.
The recovery installer must have the exact successful transcript; its manifest, active
release, reported version, and callable launcher must all identify the candidate.
Evidence reports `upgradeMethod: installer-recovery`, `installerRecoveryVerified: true`,
and `updateVerified: false`, retaining the failed direct attempt separately. Any failure
in settlement or recovery keeps promotion blocked. Native Windows regression coverage
holds an actual non-delete-sharing handle over a current worker heartbeat and requires
that worker to survive and publish its successful npm result.

For a real affected installation, let the failed updater exit, then use the new official
installer with `--repair` naming its absolute capsule path and the same channel/selector.
The capsule is in the transaction's `update-recovery` directory; preserve it. This explicit
mode independently validates ownership even when npm left the package manifest or CLI
incomplete, refuses recorded live owners and any native package/recovery writer, installs
with the capsule's explicit prefix, and activates in the authenticated data directory.
It never delegates back into the immutable or partial predecessor. Do not delete configuration,
sessions, history, or transaction files, and do not run a second package writer while
the first is active. The smoke's process stopping is limited to its disposable fixture;
it is not permission to terminate arbitrary installed sessions. On the next update,
the repaired updater can settle the abandoned ownership-released journal when the
requested target is already active, the installed package and full launcher set match,
the capsule authority validates, and both recorded recovery owners are dead. It then
reports up to date rather than restarting the old capsule. Live owners and unavailable
or mismatched authority retain the normal recovery path; state is never simply erased.

## Safe release-command validation

Use the isolated harness rather than a live release to validate changes to this command:

```sh
npm exec --no -- vitest run test/repository-governance/release-target.test.ts test/repository-governance/release-command.test.ts --maxWorkers=1 --minWorkers=1
```

It uses disposable local Git repositories and fake GitHub, registry, and publication
services. All release-command integration bodies share one finite 45-second hang
bound; assertions are never retried or converted to success. Ordinary Windows setup
observations remain in validation-phase evidence so Git process or Defender variance
can be diagnosed without scattered undersized per-case limits. It does not publish a
package or create production version PRs. A real release remains a separate deliberate
operation.

## Branch protection rationale

The `develop`, `master`, release-tag, and Actions event-policy overrides are declared in
`.github/protection.json` for the shared `timurproko/MyWorkflows` protection tooling.
The declaration retains merge and squash methods, the release App bypass, and both
existing privileged workflow paths; review labels add only separate advisory coverage.
Declaration changes do not apply live settings.
`master` and release tags are written only after publication.

Do not add direct-push bypasses. Approval count, strict-base validation, repository
merge methods, Actions allowance/SHA enforcement, Dependabot, and npm environment
protection remain explicit maintainer decisions; governance automation does not
silently change them. Repository mutation remains a separate confirmed administrative
operation through `check-github-repository-governance.mjs`.
