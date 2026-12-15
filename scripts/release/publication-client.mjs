import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { stripVTControlCharacters } from "node:util";
import { matchesStableValidationRun, STABLE_VALIDATION_WORKFLOW } from "./release-approval.mjs";

const POLL_INTERVAL_MS = 5_000;
const RUN_APPEAR_TIMEOUT_MS = 5 * 60_000;

export function run(executable, args, options = {}) {
  return (execFileSync(executable, args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], ...options }) ?? "").trim();
}

export function git(args, options = {}) { return run("git", args, options); }
export function gh(args, options = {}) { return run("gh", args, options); }

export function repositoryName() {
  return gh(["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"]);
}

export async function authoritativeDevelopHead() {
  git(["fetch", "origin", "develop"], { stdio: ["ignore", "ignore", "inherit"] });
  return git(["rev-parse", "origin/develop"]);
}

export async function resolveDevelopPreview(source, options = {}) {
  if (!/^[a-f0-9]{40}$/.test(source)) throw new Error(`develop source is not a full commit: ${source}`);
  const manifestText = options.manifestText ?? git(["show", `${source}:package.json`]);
  const manifest = JSON.parse(manifestText);
  const base = /^(\d+\.\d+\.\d+)(?:-dev(?:\.\d+)?)?$/.exec(manifest.version)?.[1];
  if (!base || manifest.version === base) throw new Error(`develop source declares ${manifest.version}; a development publication requires an open -dev version`);

  const repository = options.repository ?? repositoryName();
  const pullsText = options.pullsText ?? gh([
    "api", "-H", "Accept: application/vnd.github+json",
    `repos/${repository}/commits/${source}/pulls`,
  ]);
  const pulls = JSON.parse(pullsText);
  const matches = pulls.filter(pull => pull?.merged_at && pull?.base?.ref === "develop" && pull?.merge_commit_sha === source);
  if (matches.length !== 1 || !Number.isInteger(matches[0]?.number) || matches[0].number < 1) {
    throw new Error(`develop commit ${source} has ${matches.length} unique merged pull request associations; expected exactly one`);
  }
  const number = matches[0].number;
  // Rationale: the version carries the first-parent commit count so later merges sort above earlier
  // ones whatever their pull request numbers; the pull request is recorded in the published manifests.
  const count = (options.commitCount ?? git(["rev-list", "--count", "--first-parent", source])).trim();
  if (!/^[1-9]\d*$/.test(count)) throw new Error(`could not count develop commits for ${source}: ${JSON.stringify(count)}`);
  return { source, pullRequest: number, version: `${base}-dev.${count}`, packageName: manifest.name };
}

export async function registryVersion(packageName, version, fetchImpl = fetch) {
  const response = await fetchImpl(`https://registry.npmjs.org/${encodeURIComponent(packageName)}/${version}`, {
    headers: { accept: "application/json", "cache-control": "no-cache" },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`npm registry returned HTTP ${response.status} for ${packageName}@${version}`);
  const manifest = await response.json();
  if (manifest.version !== version) throw new Error(`npm returned ${manifest.version ?? "no version"} for ${packageName}@${version}`);
  return manifest;
}

async function registryNextVersion(packageName, fetchImpl) {
  const response = await fetchImpl(`https://registry.npmjs.org/-/package/${encodeURIComponent(packageName)}/dist-tags?verify=${Date.now()}`, {
    headers: { accept: "application/json", "cache-control": "no-cache" },
    signal: AbortSignal.timeout(30_000), redirect: "error",
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`npm registry returned HTTP ${response.status} for ${packageName} dist-tags`);
  const tags = await response.json();
  if (!tags || typeof tags !== "object" || Array.isArray(tags) || (tags.next !== undefined && typeof tags.next !== "string")) {
    throw new Error(`npm returned invalid dist-tags for ${packageName}`);
  }
  return tags.next ?? null;
}

/** Complete a numbered preview only after both immutable packages and public next tags exist. */
export async function publishDevelopmentPreview(preview, installerPackageName, options = {}) {
  const { source, version, packageName, pullRequest } = preview;
  const fetchImpl = options.fetch ?? fetch;
  const log = options.log ?? (message => process.stdout.write(`[develop] ${message}\n`));
  const names = [packageName, installerPackageName];
  const versions = () => Promise.all(names.map(name => registryVersion(name, version, fetchImpl)));
  const nextTags = () => Promise.all(names.map(name => registryNextVersion(name, fetchImpl)));
  const existing = await versions();
  if (existing.every(manifest => manifest !== null) && (await nextTags()).every(tag => tag === version)) {
    log(`${version} already published for both packages on npm next (#${pullRequest}); nothing to build or publish`);
    return;
  }

  log(existing.some(manifest => manifest !== null)
    ? `recovering ${version} for ${source}; existing package bytes will be verified and exercised before npm next promotion`
    : `requesting ${version} for ${source}`);
  await dispatchPublication("develop", source, version, options);
  const published = await versions();
  for (const [index, manifest] of published.entries()) {
    if (manifest === null) throw new Error(`publication succeeded but npm does not serve ${names[index]}@${version}`);
  }
  const tags = await nextTags();
  for (const [index, tag] of tags.entries()) {
    if (tag !== version) throw new Error(`publication succeeded but ${names[index]} npm next names ${tag ?? "no version"}, not ${version}`);
  }
  log(`published ${version} on npm next (#${pullRequest})`);
}

const MAX_FAILURE_LINES = 10;
const MAX_FAILURE_JOBS = 4;
const QUIET_READ = { stdio: ["ignore", "pipe", "pipe"], timeout: 30_000, maxBuffer: 16 * 1024 * 1024 };
const FAILED_CONCLUSIONS = new Set(["failure", "timed_out", "cancelled", "action_required", "startup_failure", "stale"]);

function plainText(value, limit = 320) {
  const text = stripVTControlCharacters(String(value ?? "")).split(/\r?\n/u)[0]
    .replace(/[\u0000-\u001f\u007f-\u009f]/gu, " ").replace(/\s+/gu, " ").trim();
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function shortJobName(name) {
  const text = plainText(name, 160).replace(/^(?:Develop|Stable|Nightly|Candidate) \/ /u, "");
  const lane = /^Validate (?:sequential )?\(?(linux|darwin|win32)-node(\d+)/u.exec(text);
  if (lane) return `${{ linux: "Linux", darwin: "macOS", win32: "Windows" }[lane[1]]} validation (Node ${lane[2]})`;
  if (/^Stage .* on npm$/u.test(text)) return "npm staging";
  return text;
}

function publicationStepCounter(job) {
  const steps = job.steps;
  if (job.conclusion === "skipped" || !Array.isArray(steps) || steps.length === 0
    || steps.some(step => !step || !["pending", "queued", "in_progress", "completed"].includes(step.status))) return "";
  const current = job.conclusion === "success" ? steps.length
    : steps.findLastIndex(step => step.status === "in_progress" || step.status === "completed") + 1;
  return ` (${current}/${steps.length})`;
}

function isAggregate(job) {
  return /^(?:Validate publication lanes|Publication result)$/u.test(shortJobName(job.name));
}

function readPublicationJobs(execute, repository, runId, attempt) {
  const path = `repos/${repository}/actions/runs/${runId}${attempt === undefined ? "" : `/attempts/${attempt}`}/jobs?per_page=100`;
  const pages = JSON.parse(execute("gh", [
    "api", path, "--paginate", "--slurp",
  ], QUIET_READ));
  if (!Array.isArray(pages) || pages.some(page => !Array.isArray(page?.jobs)
    || page.jobs.some(job => !job || !Number.isSafeInteger(job.id) || job.id < 1 || typeof job.name !== "string"))) {
    throw new Error("GitHub job status is unavailable");
  }
  return pages.flatMap(page => page.jobs);
}

function isRunnerAllocationFailure(job, annotations) {
  return job.status === "completed" && Array.isArray(job.steps) && job.steps.length === 0 && annotations.length > 0
    && annotations.every(message => typeof message === "string"
      && /^The job was not acquired by Runner of type hosted even after multiple attempts\.?$/iu.test(message.trim()));
}

function assessPublicationFailure(execute, repository, jobs) {
  const failed = jobs.filter(job => FAILED_CONCLUSIONS.has(job.conclusion));
  const primary = failed.filter(job => !isAggregate(job));
  const selected = primary.length > 0 ? primary : failed;
  const annotations = new Map();
  for (const job of selected.slice(0, MAX_FAILURE_JOBS)) {
    let messages = [];
    try {
      const pages = JSON.parse(execute("gh", [
        "api", `repos/${repository}/check-runs/${job.id}/annotations`, "--paginate", "--slurp",
      ], QUIET_READ));
      if (!Array.isArray(pages) || pages.some(page => !Array.isArray(page))
        || pages.flat().some(annotation => !annotation || !["notice", "warning", "failure"].includes(annotation.annotation_level)
          || typeof annotation.message !== "string")) throw new Error("invalid failure annotations");
      messages = pages.flat().filter(annotation => annotation.annotation_level === "failure").map(annotation => annotation.message);
    } catch { /* Provenance: missing evidence is never proof of an allocation-only failure. */ }
    annotations.set(job.id, messages);
  }
  return { failed, primary, selected, annotations,
    runnerAllocationOnly: primary.length > 0 && primary.length <= MAX_FAILURE_JOBS
      && primary.every(job => isRunnerAllocationFailure(job, annotations.get(job.id) ?? [])),
  };
}

function publicationState(jobs) {
  const staging = jobs.filter(job => shortJobName(job.name) === "npm staging");
  if (staging.length > 0 && staging.every(job => job.conclusion === "skipped")) return "Publication blocked before npm staging.";
  if (staging.length > 0) return `npm staging: ${staging.map(job => plainText(job.conclusion || job.status || "unknown", 40)).join(", ")}. Packages may already exist; inspect the registry before retrying.`;
  return "npm publication state is unknown; inspect the log and registry before retrying.";
}

/** Prioritize producer failures without mistaking downstream gates or missing evidence for a cause. */
export function describePublicationFailure(runId, options = {}) {
  const execute = options.run ?? run;
  const repository = options.repository ?? repositoryName();
  let jobs = options.jobs;
  try { jobs ??= readPublicationJobs(execute, repository, runId); }
  catch { jobs = []; }
  return formatPublicationFailure(runId, { ...options, repository }, jobs, assessPublicationFailure(execute, repository, jobs));
}

function formatPublicationFailure(runId, options, jobs, assessment) {
  const url = `https://github.com/${options.repository}/actions/runs/${runId}`;
  const { failed, primary, selected, annotations, runnerAllocationOnly } = assessment;
  const heading = `${options.validation ? "Validation" : "Publication"} failed${options.version ? `: ${plainText(options.version, 80)}` : ""} (run ${runId})`;
  const lines = [];
  let remaining = MAX_FAILURE_LINES;
  for (const job of selected.slice(0, MAX_FAILURE_JOBS)) {
    const messages = [...new Set((annotations.get(job.id) ?? []).map(message => plainText(message)))]
      .filter(text => text && !/^Process completed with exit code \d+\.?$/u.test(text));
    lines.push(`${shortJobName(job.name)} [${plainText(job.conclusion, 40)}]`);
    const visible = messages.slice(0, remaining);
    lines.push(...(visible.length > 0 ? visible : [messages.length > 0 ? "Additional diagnostics in the full log." : "Detailed failure evidence unavailable; see the full log."]));
    remaining -= visible.length;
  }
  if (selected.length > MAX_FAILURE_JOBS) lines.push(`${selected.length - MAX_FAILURE_JOBS} additional failed jobs in the full log.`);
  if (selected.length === 0) lines.push("Failed job details unavailable; see the full log.");
  if (primary.length > 0 && failed.some(isAggregate)) lines.push("Downstream lane/result checks also failed.");
  if (runnerAllocationOnly) lines.push("GitHub could not allocate a hosted runner; affected jobs ran no steps. This is an infrastructure failure, not a test failure.");
  if (options.validation) {
    lines.push("The draft was not published.");
    lines.push(options.retryExhausted
      ? "Automatic hosted-runner recovery exhausted (maximum 3 attempts). Next: check hosted runner availability and the run above before manually rerunning failed jobs in GitHub Actions; no code fix is indicated."
      : runnerAllocationOnly
        ? "Next: rerun the release command after checking hosted runner availability; no code fix is indicated."
        : "Next: fix the validation failure, then rerun the release command to prepare or resume its draft.");
  } else {
    lines.push(publicationState(jobs));
    lines.push(runnerAllocationOnly
      ? `Next: ${options.develop ? "retry npm run develop" : "retry the workflow"} after checking the run above. No code fix is indicated; if this persists, check GitHub Actions runner availability.`
      : options.develop ? "Next: fix the failure, then rerun npm run develop after checking the run above." : "Next: inspect the full log and fix the failure before retrying.");
  }
  return [heading, `Full log: ${url}`, "", ...lines.map(line => `  * ${line}`)].join("\n");
}

function publicationColorEnabled(options) {
  const environment = options.environment ?? process.env;
  const terminal = options.isTTY ?? process.stdout.isTTY;
  return Boolean(terminal) && environment.NO_COLOR === undefined
    && environment.TERM !== "dumb" && environment.FORCE_COLOR !== "0";
}

function formatPublicationProgress(label, name, color) {
  const codes = { Running: 33, Passed: 32, Failed: 31, Skipped: 90 };
  const dot = color ? `\u001b[${codes[label]}m●\u001b[39m` : "●";
  return `  ${dot} ${`${label}:`.padEnd(8)} ${name}\n`;
}

function fitPublicationName(name, width) {
  // Rationale: a conservative two-cell budget for non-ASCII code points avoids underestimating row width.
  const cellBudget = character => character.codePointAt(0) <= 0x7f ? 1 : 2;
  if ([...name].reduce((total, character) => total + cellBudget(character), 0) <= width) return name;
  let result = "";
  let used = 0;
  for (const character of name) {
    const cells = cellBudget(character);
    if (used + cells > width - 1) break;
    result += character;
    used += cells;
  }
  return `${result}…`;
}

function createPublicationProgress(options) {
  const write = options.write ?? (text => process.stdout.write(text));
  const color = publicationColorEnabled(options);
  const environment = options.environment ?? process.env;
  let interactive = Boolean(options.isTTY ?? process.stdout.isTTY) && environment.TERM !== "dumb";
  const rows = new Map();
  let geometry;
  let hasProgress = false;
  const stopUpdating = () => { interactive = false; };
  if (interactive) process.stdout.on("resize", stopUpdating);
  const update = (id, label, name, counter = "") => {
    hasProgress = true;
    const size = options.terminalSize?.() ?? { columns: process.stdout.columns, rows: process.stdout.rows };
    const index = rows.get(id);
    const count = rows.size + (index === undefined ? 1 : 0);
    // Platform: a resize may reflow old rows, and off-screen rows cannot be addressed safely.
    // Abandon cursor updates for this observation rather than risk overwriting unrelated output.
    if (!Number.isInteger(size.columns) || size.columns < 16 || !Number.isInteger(size.rows) || count >= size.rows
      || (geometry && (geometry.columns !== size.columns || geometry.rows !== size.rows))) interactive = false;
    if (!interactive) {
      write(formatPublicationProgress(label, `${name}${counter}`, color));
      return;
    }
    geometry = { ...size };
    // Invariant: the fixed prefix occupies 13 cells; leave the last column unused to avoid wrapping.
    const width = size.columns - 14;
    const fitted = counter && width > counter.length + 1
      ? `${fitPublicationName(name, width - counter.length)}${counter}`
      : fitPublicationName(`${name}${counter}`, width);
    const line = formatPublicationProgress(label, fitted, color);
    if (index === undefined) {
      rows.set(id, rows.size);
      write(line);
    } else {
      const distance = rows.size - index;
      write(`\u001b[${distance}A\r\u001b[2K${line.slice(0, -1)}\u001b[${distance}B\r`);
    }
  };
  return { update, finish: () => {
    process.stdout.off("resize", stopUpdating);
    // Invariant: the header already supplies the separator when no job rows were displayed.
    if (hasProgress) write("\n");
  } };
}

function isOptionalSkippedJob(job) {
  return /^(?:Snapshot the stable Release note|Full documentation review|Validate Windows shard|Reconstruct Windows lane|Complete stable release records)(?: \(|$)/u.test(shortJobName(job.name));
}

function canRetryCandidateAllocation(jobs, assessment) {
  const producer = /^(?:Select trusted publication source|Snapshot the stable Release note|Resolve numbered publication|Full documentation review|Obtain exact package \d+\.\d+\.\d+|(?:Linux|macOS|Windows) validation \(Node \d+\)|Validate Windows shard(?: \(.*\))?|Reconstruct Windows lane(?: \(.*\))?)$/u;
  return assessment.runnerAllocationOnly && new Set(jobs.map(job => job.id)).size === jobs.length
    && jobs.every(job => Number.isSafeInteger(job.id) && job.id > 0 && job.status === "completed"
      && (job.conclusion === "success" || job.conclusion === "skipped" || FAILED_CONCLUSIONS.has(job.conclusion)))
    && assessment.primary.every(job => producer.test(shortJobName(job.name)));
}

function isStableCandidateRun(current, repository, runId, source, version) {
  return current?.id === runId && matchesStableValidationRun(current, source, version)
    && current.repository?.full_name?.toLowerCase() === repository.toLowerCase()
    && Number.isSafeInteger(current.run_attempt) && current.run_attempt > 0;
}

/** Observes workflow progress with shared terminal safety and phase-specific completion semantics. */
async function waitForWorkflow(runId, version, repository, options, validation = false, source) {
  const execute = options.run ?? run;
  const wait = options.sleep ?? sleep;
  const controller = new AbortController();
  const signal = options.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal;
  const interrupt = () => controller.abort();
  const states = new Map();
  const write = options.write ?? (text => process.stdout.write(text));
  let progress = createPublicationProgress(options);
  let retryRequests = 0;
  let awaitingAttempt;
  let latestAttempt = 0;
  const stopped = reason => new Error(validation
    ? `Stopped watching validation ${plainText(version, 80)} (run ${runId}): ${reason}.\nRemote outcome unknown; validation may still be running. Rerun the release command to resume this run.\nFull log: https://github.com/${repository}/actions/runs/${runId}`
    : `Stopped watching ${plainText(version, 80)} (run ${runId}): ${reason}.\nRemote outcome unknown; it may still be running. Check this run before starting another publication.\nFull log: https://github.com/${repository}/actions/runs/${runId}`);
  const pause = async ms => {
    try { await wait(ms, undefined, { signal }); }
    catch { throw stopped(signal.aborted ? "interrupted" : "status waiting unavailable"); }
    if (signal.aborted) throw stopped("interrupted");
  };
  const readCurrent = () => {
    const current = JSON.parse(execute("gh", ["api", `repos/${repository}/actions/runs/${runId}`], QUIET_READ));
    if (typeof current?.status !== "string" || (current.status === "completed" && typeof current.conclusion !== "string")
      || (validation && (!isStableCandidateRun(current, repository, runId, source, version)
        || !["completed", "queued", "in_progress", "waiting", "pending", "requested"].includes(current.status)
        || current.run_attempt < latestAttempt))) throw new Error("missing or mismatched run status");
    if (validation) latestAttempt = current.run_attempt;
    return current;
  };
  const readJobs = current => readPublicationJobs(execute, repository, runId, validation ? current.run_attempt : undefined);
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", interrupt);
  try {
    while (!signal.aborted) {
      let current;
      let jobs;
      try {
        current = readCurrent();
        // Protocol: an accepted rerun may still expose the old completed attempt for a while.
        if (!awaitingAttempt || current.run_attempt > awaitingAttempt.previous) jobs = readJobs(current);
      } catch {
        throw stopped(signal.aborted ? "interrupted" : "GitHub status unavailable");
      }
      if (signal.aborted) break;
      if (awaitingAttempt) {
        if (current.run_attempt <= awaitingAttempt.previous) {
          if (--awaitingAttempt.reads <= 0 || Date.now() >= awaitingAttempt.deadline) {
            throw stopped("new validation attempt was not acknowledged within 5 minutes");
          }
          await pause(POLL_INTERVAL_MS);
          continue;
        }
        awaitingAttempt = undefined;
      }
      for (const job of jobs) {
        if (isAggregate(job)) continue;
        const state = job.status === "completed" ? job.conclusion : job.status;
        if (state !== "in_progress" && state !== "success" && state !== "skipped" && !FAILED_CONCLUSIONS.has(state)) continue;
        if (state === "skipped" && !states.has(job.id) && isOptionalSkippedJob(job)) continue;
        const counter = publicationStepCounter(job);
        const signature = `${state}${counter}`;
        if (states.get(job.id) === signature) continue;
        states.set(job.id, signature);
        const label = state === "in_progress" ? "Running" : state === "success" ? "Passed" : state === "skipped" ? "Skipped" : "Failed";
        progress.update(job.id, label, shortJobName(job.name), counter);
      }
      if (current.status === "completed") {
        if (current.conclusion === "success") return current;
        let assessment = assessPublicationFailure(execute, repository, jobs);
        const failure = (retryExhausted = false) => formatPublicationFailure(runId,
          { repository, version, develop: !validation, validation, retryExhausted }, jobs, assessment);
        if (!validation || !canRetryCandidateAllocation(jobs, assessment)) throw new Error(failure());
        if (retryRequests >= 2 || current.run_attempt >= 3) throw new Error(failure(true));
        const backoff = current.run_attempt * 30_000;
        progress.finish();
        write(`[validation] Hosted runner unavailable; waiting ${backoff / 1_000}s before retrying failed jobs (attempt ${current.run_attempt + 1}/3).\nFull log: https://github.com/${repository}/actions/runs/${runId}\n\n`);
        progress = createPublicationProgress(options);
        await pause(backoff);
        let fresh;
        try {
          fresh = readCurrent();
          jobs = readJobs(fresh);
        } catch { throw stopped("GitHub retry admission unavailable"); }
        if (signal.aborted) throw stopped("interrupted");
        // Concurrency: another observer may have already resumed this run while we backed off.
        if (fresh.run_attempt !== current.run_attempt || fresh.status !== "completed" || fresh.conclusion === "success") continue;
        assessment = assessPublicationFailure(execute, repository, jobs);
        if (signal.aborted) throw stopped("interrupted");
        if (!canRetryCandidateAllocation(jobs, assessment)) throw new Error(failure());
        try {
          execute("gh", ["api", "-X", "POST", `repos/${repository}/actions/runs/${runId}/rerun-failed-jobs`], QUIET_READ);
        } catch {
          throw stopped("failed-jobs rerun was refused or its outcome is uncertain; check Actions rerun permission and the current run before resuming");
        }
        retryRequests += 1;
        awaitingAttempt = { previous: fresh.run_attempt, deadline: Date.now() + RUN_APPEAR_TIMEOUT_MS,
          reads: Math.ceil(RUN_APPEAR_TIMEOUT_MS / POLL_INTERVAL_MS) + 1 };
        continue;
      }
      await pause(POLL_INTERVAL_MS);
    }
    if (signal.aborted) throw stopped("interrupted");
  } finally {
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", interrupt);
    progress.finish();
  }
}

export async function dispatchPublication(channel, source, version, options = {}) {
  const execute = options.run ?? run;
  if (channel !== "develop") throw new Error("stable publication starts only when an authorized human publishes the prepared draft Release");
  const write = options.write ?? (text => process.stdout.write(text));
  const wait = options.sleep ?? sleep;
  const repository = options.repository ?? repositoryName();
  execute("gh", ["auth", "status"], QUIET_READ);
  const requestId = options.requestId ?? randomUUID();
  execute("gh", [
    "workflow", "run", "develop.yml", "--ref", "develop",
    "-f", `source_sha=${source}`,
    "-f", `request_id=${requestId}`,
  ], QUIET_READ);

  const deadline = Date.now() + RUN_APPEAR_TIMEOUT_MS;
  let runId;
  while (Date.now() < deadline) {
    const runs = JSON.parse(execute("gh", [
      "run", "list", "--repo", repository, "--workflow", "develop.yml", "--event", "workflow_dispatch",
      "--json", "databaseId,displayTitle", "--limit", "50",
    ], QUIET_READ));
    runId = runs.find(entry => entry.displayTitle?.includes(requestId))?.databaseId;
    if (runId !== undefined) break;
    await wait(POLL_INTERVAL_MS);
  }
  if (runId === undefined) throw new Error(`publication request ${requestId} did not appear in GitHub Actions within 5 minutes`);

  const url = `https://github.com/${repository}/actions/runs/${runId}`;
  write(`\n[publication] ${plainText(version, 80)} — run ${runId}\nFull log: ${url}\n\n`);
  await waitForWorkflow(runId, version, repository, options);
  write("[workflow] passed; verifying npm packages.\n");
  return runId;
}

/** Starts, or reuses, candidate validation of a prepared stable source and returns its run. */
export async function dispatchStableValidation(candidate, options = {}) {
  const { repository, source, version } = candidate ?? {};
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u.test(repository ?? "") || !/^[a-f0-9]{40}$/u.test(source ?? "")
    || !/^\d+\.\d+\.\d+$/u.test(version ?? "")) {
    throw new Error("stable validation candidate identity is invalid");
  }
  const execute = options.run ?? run;
  const wait = options.sleep ?? sleep;
  const workflow = STABLE_VALIDATION_WORKFLOW.split("/").at(-1);
  const listRuns = () => {
    const runs = JSON.parse(execute("gh", [
      "api", `repos/${repository}/actions/workflows/${workflow}/runs?event=workflow_dispatch&head_sha=${source}&per_page=100`,
    ], QUIET_READ)).workflow_runs;
    if (!Array.isArray(runs)) throw new Error("GitHub candidate run listing is invalid");
    return runs;
  };
  execute("gh", ["auth", "status"], { stdio: ["ignore", "ignore", "pipe"] });
  // Rationale: a running or successful validation of the same source and version already proves
  // what another run would, so a repeated command reuses it instead of paying for the suite twice.
  const matching = listRuns().filter(entry => matchesStableValidationRun(entry, source, version)
    && Number.isSafeInteger(entry.id) && entry.id > 0).sort((left, right) => right.id - left.id);
  let reusable = matching.find(entry => entry.status !== "completed" || entry.conclusion === "success");
  if (!reusable && matching.length > 0 && FAILED_CONCLUSIONS.has(matching[0].conclusion)) {
    const latest = matching[0];
    try {
      const current = JSON.parse(execute("gh", ["api", `repos/${repository}/actions/runs/${latest.id}`], QUIET_READ));
      if (isStableCandidateRun(current, repository, latest.id, source, version)) {
        if (current.status !== "completed" || current.conclusion === "success") reusable = current;
        else {
          const jobs = readPublicationJobs(execute, repository, current.id, current.run_attempt);
          const assessment = assessPublicationFailure(execute, repository, jobs);
          // Invariant: exhausted allocation failures remain reusable so a restart cannot reset their ceiling.
          if (canRetryCandidateAllocation(jobs, assessment)) reusable = current;
        }
      }
    } catch { /* Provenance: unproven failed-run evidence does not authorize automatic recovery. */ }
  }
  if (reusable) return { runId: reusable.id, url: reusable.html_url, reused: true };

  const requestId = options.requestId ?? randomUUID();
  execute("gh", [
    "workflow", "run", workflow, "--ref", "develop",
    "-f", `source_sha=${source}`, "-f", `version=${version}`, "-f", `request_id=${requestId}`,
  ], { stdio: ["ignore", "ignore", "pipe"] });
  const deadline = Date.now() + RUN_APPEAR_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const started = listRuns().find(entry => entry.display_title === `Stable candidate v${version} ${requestId}`);
    if (started) {
      if (!matchesStableValidationRun(started, source, version) || typeof started.html_url !== "string" || !started.html_url.startsWith("https://")) {
        throw new Error(`stable validation run ${started.id} does not match the default-branch request for ${source}`);
      }
      return { runId: started.id, url: started.html_url, reused: false };
    }
    await wait(POLL_INTERVAL_MS);
  }
  throw new Error(`stable validation request ${requestId} did not appear in GitHub Actions within 5 minutes`);
}

/** Observes a new or reused stable candidate without publishing packages or cancelling its remote run. */
export async function waitForStableValidation(validation, options = {}) {
  const { repository, runId, source, version, reused } = validation ?? {};
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u.test(repository ?? "") || !Number.isSafeInteger(runId) || runId < 1
    || !/^[a-f0-9]{40}$/u.test(source ?? "") || !/^\d+\.\d+\.\d+$/u.test(version ?? "")) {
    throw new Error("stable validation observation identity is invalid");
  }
  const write = options.write ?? (text => process.stdout.write(text));
  write(`\n[validation] ${version} — run ${runId}${reused ? " (existing)" : ""}\nFull log: https://github.com/${repository}/actions/runs/${runId}\n\n`);
  return waitForWorkflow(runId, version, repository, options, true, source);
}

export async function localPackageIdentity() {
  const manifest = JSON.parse(await readFile("package.json", "utf8"));
  return { name: manifest.name, version: manifest.version };
}
