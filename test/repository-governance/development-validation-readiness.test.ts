import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  classifyCurrentReleaseReopeningValidationRoute,
  classifyDevelopmentValidationReadiness,
  classifyReleaseReopeningValidationRoute,
} from "../../scripts/release/development-validation-readiness.mjs";

const run = promisify(execFile);
const readiness = parse(await readFile(".github/workflows/ci.yml", "utf8")).jobs.readiness;
const finalizationStep = readiness.steps.find((step: { id?: string }) => step.id === "finalization");
const classifyStep = readiness.steps.find((step: { id?: string }) => step.id === "readiness");

// Rationale: these workflow expressions use the JS-compatible Actions operator subset; Actions renders a missing value as "".
function expression(source: string, context: object) {
  const value = runInNewContext(source.replace(/^\$\{\{\s*|\s*\}\}$/gu, ""), context);
  return value === undefined || value === null ? "" : String(value);
}

const change = "pi-upgrade-1-12-0";
const archive = `openspec/changes/archive/2026-12-31-${change}/`;
const activeHead = "1".repeat(40), finalizedHead = "2".repeat(40), laterHead = "3".repeat(40), base = "4".repeat(40);
const plan = "## Proposal\n\nPin the Pi engine to 1.12.0.\n\n## Implementation\n\n- [x] The pinned Pi engine is 1.12.0 and a1 builds against it.\n\n"
  + "## Acceptance\n\n- a1 runs on the pinned Pi engine 1.12.0.\n\n## Automation\n\n<details>\n<summary>Used by CI to link this PR to its OpenSpec change</summary>\n\n";
const automation = (value: object) => `${plan}\`\`\`openspec-implementation\n${JSON.stringify(value, null, 2)}\n\`\`\`\n\n</details>\n`;
const linkOnly = automation({ version: 3, change });
const olderEntries = automation({ version: 3, change, archive, acceptanceManifest: `${archive}acceptance.md`, finalizedHead });

/**
 * Run the readiness job as Actions would for one pull request event: the shared finalization step's outputs and the
 * event feed the classification step's environment, and the trusted readiness script decides.
 */
async function decide(body: string, head: string, finalization: Record<string, string>) {
  const context = {
    github: { event_name: "pull_request", event: { pull_request: { number: 1022, draft: false, body, head: { sha: head }, base: { sha: base } } } },
    steps: { finalization: { outputs: finalization } },
    secrets: { GITHUB_TOKEN: "" },
  };
  expect(expression(finalizationStep.if, context)).toBe("true");
  const env = Object.fromEntries(Object.entries(classifyStep.env as Record<string, string>).map(([name, value]) => [name, expression(value, context)]));
  const folder = await mkdtemp(join(tmpdir(), "a1-readiness-"));
  const output = join(folder, "output");
  try {
    const exit = await run(process.execPath, ["scripts/release/development-validation-readiness.mjs"], {
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, ...env, GITHUB_OUTPUT: output },
    }).then(() => 0, (error: { code?: number }) => error.code ?? -1);
    const outputs = Object.fromEntries((await readFile(output, "utf8")).split("\n").filter(Boolean).map(line => line.split("=", 2)));
    return { exit, validate: outputs.validate, reason: outputs.reason };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

// Rationale: the delivery bot stopped writing archive and finalizedHead into the description (MyWorkflows a334d2b), so an
// OpenSpec-linked pull request validates once MyWorkflows' openspec-finalization action reads its head as finalized.
describe("development validation readiness with the shared finalization reading", () => {
  it("validates a finalized pull request whose description carries only the link", async () => {
    await expect(decide(linkOnly, finalizedHead, { linked: "true", change, finalized: "true" }))
      .resolves.toEqual({ exit: 0, validate: "true", reason: "finalized-version-3" });
  });

  it("defers a linked pull request whose head is not finalized yet", async () => {
    await expect(decide(linkOnly, activeHead, { linked: "true", change, finalized: "false" }))
      .resolves.toEqual({ exit: 0, validate: "false", reason: "awaiting-finalization" });
  });

  it("validates a newer commit after finalization although an older description names the earlier finalizedHead", async () => {
    await expect(decide(olderEntries, laterHead, { linked: "true", change, finalized: "true" }))
      .resolves.toEqual({ exit: 0, validate: "true", reason: "finalized-version-3" });
  });

  it("fails closed when the shared finalization step left no outputs", async () => {
    await expect(decide(linkOnly, finalizedHead, {}))
      .resolves.toEqual({ exit: 1, validate: "false", reason: "finalization-state-unavailable" });
  });
});

describe("development validation readiness", () => {
  it("defers every draft before reading finalization", () => {
    expect(classifyDevelopmentValidationReadiness({ eventName: "pull_request", draft: true }))
      .toEqual({ validate: false, reason: "draft" });
  });

  it("permits a ready pull request that links no change", () => {
    expect(classifyDevelopmentValidationReadiness({ eventName: "pull_request", linked: "false", finalized: "false" }))
      .toEqual({ validate: true, reason: "ready" });
  });

  it("selects an exact current-head post-publication reopening", async () => {
    const base = "b".repeat(40), head = "a".repeat(40);
    const installerManifest = ["packages", "a1-install", "package.json"].join("/");
    const note = "## [0.2.5] - 2026-10-07\n\n### Fixed\n\n- Example.\n";
    const manifests = (version: string) => ({
      "package.json": JSON.stringify({ name: "@timurproko/a1", version }),
      "package-lock.json": JSON.stringify({ name: "@timurproko/a1", version, packages: { "": { name: "@timurproko/a1", version } } }),
      [installerManifest]: JSON.stringify({ name: "@timurproko/a1-install", version }),
    });
    const content = { [base]: manifests("0.2.5-dev"), [head]: { ...manifests("0.2.6-dev"), "docs/releases/0.2.5.md": note } };
    const pull = {
      number: 706, changed_files: 4, draft: false, body: "Reopens development.",
      user: { login: "openspec-ci[bot]", id: 329165293, type: "Bot" },
      base: { ref: "develop", sha: base },
      head: { ref: "chore/release-0.2.6-dev", sha: head, repo: { full_name: "owner/repo" } },
    };
    const reader = {
      repository: "owner/repo", prefix: "/repos/owner/repo",
      async pages() {
        return [
          { filename: "docs/releases/0.2.5.md", status: "added" },
          { filename: "package-lock.json", status: "modified" },
          { filename: "package.json", status: "modified" },
          { filename: installerManifest, status: "modified" },
        ];
      },
      async get(path: string) {
        if (path.endsWith("/releases/tags/v0.2.5")) return { tag_name: "v0.2.5", draft: false, prerelease: false, body: note };
        const match = /\/contents\/(.+)\?ref=([a-f0-9]{40})$/u.exec(path);
        if (!match) throw new Error(path);
        const value = (content as Record<string, Record<string, string>>)[match[2]!]?.[decodeURIComponent(match[1]!)];
        if (value === undefined) throw new Error(path);
        return { type: "file", encoding: "base64", content: Buffer.from(value).toString("base64") };
      },
    };
    await expect(classifyCurrentReleaseReopeningValidationRoute({
      eventName: "pull_request", pull, reader, expectedNumber: 706, expectedHead: head, expectedBase: base,
    })).resolves.toMatchObject({ selected: true, reason: "verified release reopening 0.2.5 -> 0.2.6-dev" });
    await expect(classifyCurrentReleaseReopeningValidationRoute({
      eventName: "pull_request", pull, reader, expectedNumber: 706, expectedHead: "c".repeat(40), expectedBase: base,
    })).rejects.toMatchObject({ recordCode: "association-event-drift" });
  });

  it("grants no reopening route to lookalikes or unavailable evidence", async () => {
    const branch = { head: { ref: "feature/ordinary" } };
    await expect(classifyReleaseReopeningValidationRoute({ eventName: "pull_request", pull: branch, reader: {} }))
      .resolves.toEqual({ selected: false, reason: "not-release-reopening" });
    const lookalike = { number: 8, changed_files: 5, head: { ref: "chore/release-0.2.6-dev" } };
    await expect(classifyReleaseReopeningValidationRoute({ eventName: "pull_request", pull: lookalike, reader: {} }))
      .resolves.toEqual({ selected: false, reason: "reopening PR must change exactly four files" });
    const unavailable = { ...lookalike, changed_files: 4 };
    await expect(classifyReleaseReopeningValidationRoute({
      eventName: "pull_request", pull: unavailable, reader: { async pages() { throw new Error("unavailable"); } },
    })).resolves.toEqual({ selected: false, reason: "release-reopening verification unavailable" });
  });

  it.each(["push", "workflow_dispatch"])("permits %s without the finalization step or a reopening route", async eventName => {
    expect(expression(finalizationStep.if, { github: { event_name: eventName } })).toBe("false");
    expect(classifyDevelopmentValidationReadiness({ eventName }))
      .toEqual({ validate: true, reason: "non-pull-request" });
    expect(classifyDevelopmentValidationReadiness({ eventName, draft: true }))
      .toEqual({ validate: true, reason: "non-pull-request" });
    await expect(classifyReleaseReopeningValidationRoute({ eventName, pull: undefined, reader: undefined }))
      .resolves.toEqual({ selected: false, reason: "not-release-reopening" });
  });
});
