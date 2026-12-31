import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { evaluateStartupTrend, isStartupEvidence, renderStartupTrend, TREND_WINDOW, type StartupTrendRun } from "../../scripts/release/startup-budget-trend.mjs";

type Profile = "a1" | "pi";
type Kind = "post-update" | "restart" | "warm";
const shell: Profile = "a1";
const pi: Profile = "pi";
const budgets: Record<Kind, number> = { "post-update": 2000, "restart": 2500, warm: 2000 };

function evidence(...samples: Array<[Profile, Kind, number]>) {
  return {
    schema: "a1-startup-performance-evidence-v1",
    enforcement: "record",
    budgetViolations: [],
    measurements: samples.map(([profileId, launchKind, elapsedMs]) => ({ profileId, launchKind, elapsedMs, budgetMs: budgets[launchKind] })),
  };
}

function run(runId: number, lanes: Record<string, unknown>): StartupTrendRun {
  return { runId, number: runId, headSha: `sha-${runId}`, url: `https://runs/${runId}`, lanes: Object.entries(lanes).map(([lane, value]) => ({ lane, evidence: value })) };
}

describe("persistent startup overrun verdict", () => {
  it("recognises the startup evidence schema only", () => {
    expect(isStartupEvidence(evidence([shell, "post-update", 1500]))).toBe(true);
    expect(isStartupEvidence({ schema: "a1-validation-outcomes-v1", outcomes: [] })).toBe(false);
    expect(isStartupEvidence(null)).toBe(false);
  });

  it("judges a key regressed only when the three most recent runs all overran", () => {
    const trend = evaluateStartupTrend([
      run(3, { "windows-2025-node22": evidence([shell, "restart", 2715], [shell, "post-update", 1700]) }),
      run(2, { "windows-2025-node22": evidence([shell, "restart", 2532], [shell, "post-update", 1650]) }),
      run(1, { "windows-2025-node22": evidence([shell, "restart", 2601], [shell, "post-update", 2012]) }),
    ]);
    expect(TREND_WINDOW).toBe(3);
    expect(trend.persistent.map(entry => entry.key)).toEqual(["windows-2025-node22/a1/restart"]);
    expect(trend.persistent[0]!.samples.map(sample => sample.elapsedMs)).toEqual([2715, 2532, 2601]);
    expect(trend.entries.find(entry => entry.key === "windows-2025-node22/a1/post-update")).toMatchObject({ verdict: "single", overruns: 1, persistent: false });
    expect(trend.summary).toBe("startup: persistent overrun on windows-2025-node22/a1/restart");
  });

  it("reports two of three, a single overrun on this run, and within budget without a regression", () => {
    const trend = evaluateStartupTrend([
      run(3, { "windows-2025-node24": evidence([pi, "warm", 2100], [shell, "post-update", 1400]) }),
      run(2, { "windows-2025-node24": evidence([pi, "warm", 1900], [shell, "post-update", 1300]) }),
      run(1, { "windows-2025-node24": evidence([pi, "warm", 2050], [shell, "post-update", 1200]) }),
    ]);
    expect(trend.persistent).toEqual([]);
    expect(trend.entries.find(entry => entry.key === "windows-2025-node24/pi/warm")).toMatchObject({ verdict: "single", overruns: 2 });
    expect(trend.currentOverruns.map(entry => entry.key)).toEqual(["windows-2025-node24/pi/warm"]);
    expect(trend.summary).toBe("startup: single overrun on windows-2025-node24/pi/warm, not persistent");
    expect(evaluateStartupTrend([run(1, { lane: evidence([shell, "post-update", 1000]) }), run(0, { lane: evidence([shell, "post-update", 900]) }), run(-1, { lane: evidence([shell, "post-update", 950]) })]).summary).toBe("startup: within budget");
  });

  it("treats a missing run, a lane without evidence, or fewer than three samples as insufficient, never persistent", () => {
    const trend = evaluateStartupTrend([
      run(3, { "windows-2025-node22": evidence([shell, "restart", 2715]), "windows-2025-node24": null }),
      run(2, { "windows-2025-node22": { schema: "a1-validation-outcomes-v1" } }),
      run(1, { "windows-2025-node22": evidence([shell, "restart", 2601]), "windows-2025-node24": evidence([shell, "restart", 2600]) }),
    ]);
    expect(trend.persistent).toEqual([]);
    expect(trend.entries.map(entry => [entry.key, entry.verdict])).toEqual([
      ["windows-2025-node22/a1/restart", "insufficient-overrun"],
      ["windows-2025-node24/a1/restart", "insufficient-overrun"],
    ]);
    expect(trend.summary).toBe("startup: single overrun on windows-2025-node22/a1/restart, not persistent");
    expect(evaluateStartupTrend([]).summary).toBe("startup: no measurements");
    expect(evaluateStartupTrend([run(9, { lane: evidence([shell, "post-update", 2500]) }), run(8, { lane: evidence([shell, "post-update", 2500]) }), run(7, { lane: evidence([shell, "post-update", 2500]) }), run(6, { lane: evidence([shell, "post-update", 100]) })]).persistent).toHaveLength(1);
  });

  it("renders the trend table newest first with the run numbers", () => {
    const trend = evaluateStartupTrend([
      run(3, { "windows-2025-node22": evidence([shell, "restart", 2715]) }),
      run(2, { "windows-2025-node22": evidence([shell, "restart", 2532]) }),
      run(1, { "windows-2025-node22": evidence([shell, "restart", 2601]) }),
    ]);
    expect(renderStartupTrend(trend)).toEqual([
      "| Lane | Profile | Launch kind | Budget | This run | Run -1 | Run -2 |",
      "| --- | --- | --- | ---: | ---: | ---: | ---: |",
      "| windows-2025-node22 | a1 | restart | 2500ms | 2715ms (over) #3 | 2532ms (over) #2 | 2601ms (over) #1 |",
    ]);
    expect(renderStartupTrend(evaluateStartupTrend([run(1, { lane: evidence([pi, "warm", 1000]) })]))).toEqual([]);
    expect(renderStartupTrend(evaluateStartupTrend([run(1, { lane: evidence([pi, "warm", 1000]) })]), { onlyPersistent: false })[2]).toBe("| lane | pi | warm | 2000ms | 1000ms #1 | n/a | n/a |");
  });
});

// Rationale: the startup budget stays judged over three nights under the shared nightly triage, which runs this
// script as its trend judge on the folder it downloads: index.json, then one folder of artifacts per run.
describe("startup trend judge for the shared nightly triage", () => {
  const folders: string[] = [];
  afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }); });

  type TrendRun = { id: number; number: number; artifacts: Record<string, Record<string, unknown>> };

  function trendFolder(runs: TrendRun[], index: unknown = {
    version: 1,
    runs: runs.map(entry => ({ id: entry.id, number: entry.number, head_sha: "21ee04d4c7b5ee6a043708e10f01473f9b393040", url: `https://github.com/timurproko/a1/actions/runs/${entry.id}`, folder: String(entry.id) })),
  }) {
    const folder = mkdtempSync(join(tmpdir(), "a1-startup-trend-"));
    folders.push(folder);
    for (const entry of runs) {
      mkdirSync(join(folder, String(entry.id)), { recursive: true });
      for (const [artifact, files] of Object.entries(entry.artifacts)) {
        for (const [file, value] of Object.entries(files)) {
          const path = join(folder, String(entry.id), artifact, file);
          mkdirSync(dirname(path), { recursive: true });
          writeFileSync(path, JSON.stringify(value));
        }
      }
    }
    writeFileSync(join(folder, "index.json"), JSON.stringify(index));
    return folder;
  }

  function judge(folder: string) {
    const result = spawnSync(process.execPath, ["scripts/release/startup-budget-trend.mjs", folder], { encoding: "utf8" });
    return { status: result.status, stdout: result.stdout.trim(), stderr: result.stderr };
  }

  function night(id: number, number: number, shellMs: number[], piMs: number[]): TrendRun {
    const kinds: Kind[] = ["post-update", "restart", "warm"];
    const samples = [...kinds.map((kind, slot): [Profile, Kind, number] => [shell, kind, shellMs[slot]!]), ...kinds.map((kind, slot): [Profile, Kind, number] => [pi, kind, piMs[slot]!])];
    return { id, number, artifacts: { [`full-regression-21ee04d4c7b5ee6a043708e10f01473f9b393040-${id}-1-windows-2025-node24-package`]: { "validation/startup-windows-2025-node24.json": evidence(...samples) } } };
  }

  it("finds nothing in a1's real nights of Dec 29 to 31, whose startup stayed within budget", () => {
    // Provenance: the Windows Node 24 package-shard startup evidence of scheduled Full regression runs #140, #139 and #138.
    const result = judge(trendFolder([
      night(52897207046, 140, [822.588134765625, 777.2900390625, 772.623046875], [728.03662109375, 698.7900390625, 702.0498046875]),
      night(52673523687, 139, [1123.65576171875, 1098.612060546875, 1069.866943359375], [990.167724609375, 950.79248046875, 959.8515625]),
      night(52452789798, 138, [1234.505615234375, 1252.095947265625, 1209.59423828125], [1080.272216796875, 1115.250732421875, 1090.979248046875]),
    ]));
    expect(result).toMatchObject({ status: 0, stdout: "" });
    expect(result.stderr).toContain("startup: within budget");
  });

  it("reports a key that overran in all three publication runs as a finding with its table", () => {
    const publication = (id: number, restartMs: number): TrendRun => ({ id, number: id, artifacts: {
      [`release-validation-0.2.7-dev.${1380 + id}-win32-node24-shard-package`]: { "validation/startup-win32-node24.json": evidence([shell, "restart", restartMs], [shell, "post-update", 1700]) },
    } });
    const result = judge(trendFolder([publication(3, 2715), publication(2, 2532), publication(1, 2601)]));
    expect(result.status).toBe(1);
    expect(result.stdout.split(/\r?\n/u)).toEqual([
      "Persistent startup-budget overrun: `win32-node24/a1/restart` overran in each of the 3 most recent runs of this workflow. Reproduce on that lane with the measured phases and fix the cause without raising the budget.",
      "",
      "| Lane | Profile | Launch kind | Budget | This run | Run -1 | Run -2 |",
      "| --- | --- | --- | ---: | ---: | ---: | ---: |",
      "| win32-node24 | a1 | restart | 2500ms | 2715ms (over) #3 | 2532ms (over) #2 | 2601ms (over) #1 |",
    ]);
  });

  it("still judges the window when one run uploaded no startup evidence, counting that night as missing", () => {
    const overran = (id: number): TrendRun => ({ id, number: id, artifacts: { [`full-regression-${id}-windows-2025-node22-package`]: { "validation/startup-windows-2025-node22.json": evidence([shell, "restart", 2715]) } } });
    const result = judge(trendFolder([overran(3), { id: 2, number: 2, artifacts: {} }, overran(1)]));
    expect(result).toMatchObject({ status: 0, stdout: "" });
    expect(result.stderr).toContain("startup: single overrun on windows-2025-node22/a1/restart, not persistent");
  });

  it("judges a recovered run by its latest attempt, since a rerun keeps the earlier attempt's artifacts", () => {
    const lane = (id: number, attempt: number, restartMs: number) => ({
      [`full-regression-21ee04d4c7b5ee6a043708e10f01473f9b393040-${id}-${attempt}-windows-2025-node24-package`]: { "validation/startup-windows-2025-node24.json": evidence([shell, "restart", restartMs]) },
    });
    const result = judge(trendFolder([
      { id: 52897207046, number: 140, artifacts: { ...lane(52897207046, 1, 2715), ...lane(52897207046, 2, 1200) } },
      { id: 52673523687, number: 139, artifacts: lane(52673523687, 1, 2532) },
      { id: 52452789798, number: 138, artifacts: lane(52452789798, 1, 2601) },
    ]));
    expect(result).toMatchObject({ status: 0, stdout: "" });
  });

  it("gives no verdict when the folder has no version 1 index or one attempt has two files for a lane", () => {
    expect(judge(trendFolder([], { runs: [] })).status).toBe(2);
    // Provenance: a publication run also copies the package shard's file into its reconstructed lane artifact.
    const copy = { "validation/startup-win32-node24.json": evidence([shell, "restart", 2715]) };
    const twice = judge(trendFolder([{ id: 7, number: 7, artifacts: { "release-validation-0.2.7-dev.1387-win32-node24-shard-package": copy, "release-validation-0.2.7-dev.1387-win32-node24": copy } }]));
    expect(twice.status).toBe(2);
    expect(twice.stderr).toContain("run 7 has more than one startup evidence file for lane win32-node24 in attempt 1");
  });
});
