/**
 * The persistent-overrun verdict for first-attempt startup measurements. One hosted Windows
 * sample says little: the same bytes measure 1.2 to 2.7 seconds against 2.0 and 2.5 second
 * budgets, so a scheduled channel records every measurement and judges a lane, profile, and
 * launch kind regressed only when its three most recent consecutive `develop` runs of the same
 * workflow all overran. The inputs are the uploaded `a1-startup-performance-evidence-v1` files
 * of those runs, newest first; nothing here measures, retries, or reads the network.
 *
 * Run as a command, it is the shared nightly triage's trend judge: it reads the trend folder the
 * triage downloads and exits 0 with no finding, 1 with the finding's Markdown on standard output,
 * or 2 when it cannot judge, which the triage reports as no verdict.
 */

import { readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";

export const STARTUP_EVIDENCE_SCHEMA = "a1-startup-performance-evidence-v1";
/** Consecutive runs that must all overrun before a key is judged regressed. */
export const TREND_WINDOW = 3;

/** True when the JSON is a startup evidence file written by the exact-package startup gate. */
export function isStartupEvidence(value) {
  return value !== null && typeof value === "object" && value.schema === STARTUP_EVIDENCE_SCHEMA && Array.isArray(value.measurements);
}

function keyOf(lane, measurement) {
  return `${lane}/${measurement.profileId}/${measurement.launchKind}`;
}

/**
 * Judge every lane, profile, and launch kind across the newest-first runs. Each run is
 * `{ runId, number?, headSha?, url?, lanes: [{ lane, evidence }] }` where `evidence` is the parsed
 * startup file or null when the lane produced none. A key with fewer than `window` measurements is
 * `insufficient`, never `persistent`; a run whose lane lacks the key simply contributes nothing.
 */
export function evaluateStartupTrend(runs, { window = TREND_WINDOW } = {}) {
  const keys = new Map();
  for (const run of runs.slice(0, window)) {
    for (const lane of run.lanes ?? []) {
      if (!isStartupEvidence(lane.evidence)) continue;
      for (const measurement of lane.evidence.measurements) {
        const key = keyOf(lane.lane, measurement);
        const entry = keys.get(key) ?? { key, lane: lane.lane, profileId: measurement.profileId, launchKind: measurement.launchKind, budgetMs: measurement.budgetMs, samples: [] };
        entry.samples.push({ runId: run.runId, number: run.number ?? null, headSha: run.headSha ?? null, url: run.url ?? null, elapsedMs: measurement.elapsedMs, budgetMs: measurement.budgetMs, overrun: measurement.elapsedMs > measurement.budgetMs });
        keys.set(key, entry);
      }
    }
  }
  const entries = [...keys.values()].sort((a, b) => a.key.localeCompare(b.key)).map(entry => {
    const insufficient = entry.samples.length < window;
    const persistent = !insufficient && entry.samples.every(sample => sample.overrun);
    const overruns = entry.samples.filter(sample => sample.overrun).length;
    return { ...entry, insufficient, persistent, overruns, verdict: persistent ? "persistent" : insufficient ? (overruns ? "insufficient-overrun" : "insufficient") : overruns ? "single" : "within-budget" };
  });
  const current = runs[0];
  const currentOverruns = entries.filter(entry => entry.samples[0]?.runId === current?.runId && entry.samples[0].overrun);
  return {
    window,
    persistent: entries.filter(entry => entry.persistent),
    currentOverruns,
    entries,
    summary: entries.length === 0 ? "startup: no measurements"
      : entries.some(entry => entry.persistent) ? `startup: persistent overrun on ${entries.filter(entry => entry.persistent).map(entry => entry.key).join(", ")}`
      : currentOverruns.length ? `startup: single overrun on ${currentOverruns.map(entry => entry.key).join(", ")}, not persistent`
      : "startup: within budget",
  };
}

/** The trend table for a candidate's evidence: one row per key, newest run first. */
export function renderStartupTrend(trend, { onlyPersistent = true } = {}) {
  const rows = onlyPersistent ? trend.persistent : trend.entries;
  if (rows.length === 0) return [];
  const lines = ["| Lane | Profile | Launch kind | Budget | " + Array.from({ length: trend.window }, (_, index) => index === 0 ? "This run" : `Run -${index}`).join(" | ") + " |",
    "| --- | --- | --- | ---: | " + Array.from({ length: trend.window }, () => "---:").join(" | ") + " |"];
  for (const entry of rows) {
    const cells = Array.from({ length: trend.window }, (_, index) => {
      const sample = entry.samples[index];
      if (!sample) return "n/a";
      const label = `${Math.round(sample.elapsedMs)}ms${sample.overrun ? " (over)" : ""}`;
      return sample.number ? `${label} #${sample.number}` : label;
    });
    lines.push(`| ${entry.lane} | ${entry.profileId} | ${entry.launchKind} | ${entry.budgetMs}ms | ${cells.join(" | ")} |`);
  }
  return lines;
}

/** A lane's startup evidence file, `startup-<lane>.json`, such as `startup-windows-2025-node24.json`. */
const EVIDENCE_FILE = /^startup-(.+)\.json$/u;

/** Evidence files under a run's folder, relative to it, so the first segment names the artifact. */
async function evidenceFiles(folder) {
  const entries = await readdir(folder, { recursive: true });
  return entries.filter(entry => EVIDENCE_FILE.test(basename(entry))).sort();
}

/**
 * The attempt that uploaded an artifact. Full regression names its artifacts
 * `full-regression-<source>-<run id>-<attempt>-<lane>-<shard>`; a name without that part counts as attempt 1.
 */
function artifactAttempt(artifact, runId) {
  const match = new RegExp(`-${runId}-(\\d+)-`, "u").exec(artifact);
  return match ? Number(match[1]) : 1;
}

/**
 * The runs of a trend folder as the shared nightly triage writes it: `index.json`
 * (`{ version: 1, runs: [{ id, number, head_sha, url, folder }] }`, newest first) and one folder per run
 * holding that run's downloaded artifacts. A run with an empty folder contributes no measurements.
 */
export async function readTrendFolder(dir) {
  const index = JSON.parse(await readFile(join(dir, "index.json"), "utf8"));
  if (index?.version !== 1 || !Array.isArray(index.runs)) throw new Error("the trend folder's index.json is not version 1");
  const runs = [];
  for (const run of index.runs) {
    const folder = join(dir, String(run.folder));
    const lanes = new Map();
    for (const entry of await evidenceFiles(folder)) {
      const evidence = JSON.parse(await readFile(join(folder, entry), "utf8"));
      if (!isStartupEvidence(evidence)) continue;
      const lane = EVIDENCE_FILE.exec(basename(entry))[1];
      // Invariant: a rerun keeps the artifacts of earlier attempts, so the latest attempt's measurement counts. Two
      // files for one lane from one attempt mean the artifact pattern also caught a copy, and nothing says which counts.
      const attempt = artifactAttempt(entry.split(/[\\/]/u)[0], run.id);
      const kept = lanes.get(lane);
      if (kept?.attempt === attempt) throw new Error(`run ${run.id} has more than one startup evidence file for lane ${lane} in attempt ${attempt}`);
      if (!kept || kept.attempt < attempt) lanes.set(lane, { attempt, evidence });
    }
    runs.push({
      runId: run.id, number: run.number ?? null, headSha: run.head_sha ?? null, url: run.url ?? null,
      lanes: [...lanes].map(([lane, kept]) => ({ lane, evidence: kept.evidence })),
    });
  }
  return runs;
}

/** The trend finding's Markdown, or null when no key overran in every run of the window. */
export function startupTrendFinding(trend) {
  if (trend.persistent.length === 0) return null;
  return [
    `Persistent startup-budget overrun: ${trend.persistent.map(entry => `\`${entry.key}\``).join(", ")} overran in each of the ${trend.window} most recent runs of this workflow. Reproduce on that lane with the measured phases and fix the cause without raising the budget.`,
    "",
    ...renderStartupTrend(trend),
  ].join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const trend = evaluateStartupTrend(await readTrendFolder(process.argv[2]));
    console.error(trend.summary);
    const finding = startupTrendFinding(trend);
    if (finding) {
      console.log(finding);
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(error);
    process.exitCode = 2;
  }
}
