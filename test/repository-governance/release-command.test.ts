import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { describe, expect, it, onTestFailed, onTestFinished } from "vitest";
import { prepareReopening } from "../../scripts/release/prepare-reopening.mjs";
import { main } from "../../scripts/release/release.mjs";
import { collectReleaseChanges, createReleaseRuntime } from "../../scripts/release/release-workflow.mjs";
import { waitForStableValidation } from "../../scripts/release/publication-client.mjs";
import { createValidationPhaseRecorder } from "../../scripts/release/validation-phase.mjs";
import { NativeRegressionTrace } from "../support/native-regression-trace.js";
import { releaseFixture } from "../support/release-command-fixture.js";

const phases = createValidationPhaseRecorder("release-command-fixture");
const INTEGRATION_TIMEOUT = 45_000;
let fixtureSequence = 0;

async function fixture(version?: string) {
  const id = ++fixtureSequence;
  const trace = new NativeRegressionTrace("release-command");
  onTestFailed(() => trace.report());
  return phases.run(`create-${id}`, () => trace.measureAsync("setup", () => releaseFixture(version, trace, dispose => {
    onTestFinished(async () => {
      await phases.cleanup(`cleanup-${id}`, dispose);
      if (process.env.NATIVE_REGRESSION_DIAGNOSTICS === "1") trace.report();
    });
  })));
}

describe("default release runtime", () => {
  it("reports a failed preparation instead of crashing on the error writer", async () => {
    const written: string[] = [];
    const stderr = process.stderr.write;
    process.stderr.write = ((text: string) => { written.push(text); return true; }) as typeof process.stderr.write;
    try {
      expect(await main(["patch", "--approve"], createReleaseRuntime())).toBe(2);
    } finally {
      process.stderr.write = stderr;
    }
    expect(written.join("")).toMatch(/^\[release\] Usage: /u);
  });
});

async function prepare(f: Awaited<ReturnType<typeof fixture>>, target = "patch") {
  expect(await main([target], f.runtime)).toBe(0);
  expect(f.drafts).toHaveLength(1);
  return f.drafts[0]!;
}

function count(text: string, value: string) {
  return text.split(value).length - 1;
}
function editUrl(draft: { html_url: string }) {
  return draft.html_url.replace("/releases/tag/", "/releases/edit/");
}

function useUnavailableHistory(f: Awaited<ReturnType<typeof fixture>>) {
  f.setReleaseChanges((base, source) => collectReleaseChanges(f.runtime.git, args => {
    if (args[0] === "repo") return "fixture/a1";
    throw new Error("historical GitHub evidence unavailable");
  }, base, source, { onWarning: f.runtime.log }));
}

describe("release preparation with real temporary Git and fake external services", () => {
  it.each([
    ["0.1.8-dev", "patch", "0.1.8", "0.1.9-dev"],
    ["0.1.8-dev", "minor", "0.2.0", "0.2.1-dev"],
    ["0.1.8-dev", "0.4.0", "0.4.0", "0.4.1-dev"],
  ])("prepares %s using %s as editable draft %s", async (current, target, stable, opening) => {
    const f = await fixture(current);
    const draft = await prepare(f, target);
    expect(draft).toMatchObject({ tag_name: `v${stable}`, name: `v${stable}`, target_commitish: f.initialHead, draft: true, prerelease: false });
    expect(draft.body).toMatch(new RegExp(`^## \\[${stable.replaceAll(".", "\\.")}\\] - \\d{4}-\\d{2}-\\d{2}`));
    expect(draft.body).toContain("### Changed");
    expect(draft.body).not.toContain(`# A1 ${stable}`);
    expect(await f.localVersion()).toBe(current);
    expect(f.logs[0]).toBe(`source ${current}; stable target ${stable}; next development ${opening}; mode prepare`);
    const output = f.logs.join("\n");
    expect(count(output, editUrl(draft))).toBe(1);
    expect(output).toContain("https://github.com/fixture/a1/actions/runs/42");
    expect(output).toContain("choose Publish release");
    expect(output).not.toContain("Save draft");
    expect(output).not.toContain("--approve");
    expect(f.events).toContain(`validation-dispatch:${f.initialHead}:${stable}`);
    expect(f.events.indexOf(`draft-create:v${stable}`)).toBeLessThan(f.events.indexOf(`validation-dispatch:${f.initialHead}:${stable}`));
    expect(f.ghCalls.some(args => args[0] === "pr")).toBe(false);
    // Invariant: the full-log line comes first; the standalone edit URL appears only after validation passed.
    const lines = output.split("\n");
    expect(lines).toContain("Full log: https://github.com/fixture/a1/actions/runs/42");
    expect(lines).toContain(editUrl(draft));
    expect(output.indexOf("actions/runs/42")).toBeLessThan(output.indexOf(editUrl(draft)));
    expect(f.events.indexOf("validation-wait:42")).toBeLessThan(f.events.lastIndexOf("log"));
  }, INTEGRATION_TIMEOUT);

  it.each([false, true])("prepares commit-linked notes despite unavailable historical GitHub evidence (existing draft: %s)", async existing => {
    const f = await fixture();
    if (existing) {
      await prepare(f);
      const tree = f.git(["rev-parse", `${f.initialHead}^{tree}`], f.remote);
      const tip = f.git(["commit-tree", tree, "-p", f.initialHead, "-m", "chore: retain unresolved maintenance"], f.remote);
      f.git(["update-ref", "refs/heads/develop", tip, f.initialHead], f.remote);
      f.git(["pull", "-q", "--ff-only", "origin", "develop"]);
    }
    const source = f.git(["rev-parse", "HEAD"]);
    const mutationCount = f.events.filter(event => /^draft-(create|update):/u.test(event)).length;
    useUnavailableHistory(f);
    const draft = await prepare(f);
    expect(draft.target_commitish).toBe(source);
    expect(draft.body).toContain(`- open fixture development ([${f.initialHead.slice(0, 12)}](https://github.com/fixture/a1/commit/${f.initialHead}))`);
    if (existing) expect(draft.body).toContain(`- retain unresolved maintenance ([${source.slice(0, 12)}](https://github.com/fixture/a1/commit/${source}))`);
    expect(f.logs.filter(line => line.startsWith("Warning:"))).toEqual([existing
      ? "Warning: 2 commits lack verified PR attribution; using commit links in the changelog."
      : "Warning: 1 commit lacks verified PR attribution; using a commit link in the changelog."]);
    expect(f.logs.join("\n")).not.toContain("uses a changelog commit link:");
    expect(f.errors).toEqual([]);
    expect(f.events.filter(event => /^draft-(create|update):/u.test(event))).toHaveLength(mutationCount + 1);
    expect(f.events).toContain(`validation-dispatch:${source}:0.1.8`);
    expect(f.events).toContain("validation-wait:42");
    expect(f.logs.join("\n")).toContain("choose Publish release");
    expect(f.gitCalls.some(call => call.args[0] === "show" && call.args.includes("--format=%s"))).toBe(true);
  }, INTEGRATION_TIMEOUT);

  it("withholds the edit link when validation fails after historical fallback", async () => {
    const f = await fixture();
    useUnavailableHistory(f);
    f.setWaitForValidation(validation => waitForStableValidation(validation, {
      isTTY: false, write: text => { f.logs.push(text); },
      run: (_executable, args) => {
        if (args[1]?.includes("/jobs?")) return JSON.stringify([{ jobs: [{ id: 7, name: "Candidate / Validate linux-node24", status: "completed", conclusion: "failure" }] }]);
        if (args[1]?.includes("/annotations")) return JSON.stringify([[{ annotation_level: "failure", message: "synthetic candidate failure" }]]);
        return JSON.stringify({ id: validation.runId, status: "completed", conclusion: "failure", run_attempt: 1,
          repository: { full_name: validation.repository }, path: ".github/workflows/release-candidate.yml", event: "workflow_dispatch",
          head_branch: "develop", head_sha: validation.source, display_title: `Stable candidate v${validation.version} fixture` });
      },
    }));
    expect(await main(["patch"], f.runtime)).toBe(1);
    expect(f.drafts).toHaveLength(1);
    const draft = f.drafts[0]!;
    expect(f.logs.join("\n")).toContain("https://github.com/fixture/a1/actions/runs/42");
    expect(f.logs.join("\n")).not.toContain(editUrl(draft));
    expect(draft.body).toContain(`/commit/${f.initialHead}`);
    expect(f.logs.filter(line => line.startsWith("Warning:"))).toEqual([
      "Warning: 1 commit lacks verified PR attribution; using a commit link in the changelog.",
    ]);
    expect(f.errors.join("\n")).toContain("Linux validation (Node 24) [failure]");
    expect(f.errors.join("\n")).toContain("synthetic candidate failure");
    expect(f.errors.join("\n")).toContain("The draft was not published");
  }, INTEGRATION_TIMEOUT);

  it("hands off the draft once after same-run hosted-runner recovery succeeds", async () => {
    const f = await fixture();
    let attempt = 1;
    const retryCalls: string[][] = [];
    f.setWaitForValidation(validation => {
      expect(validation.source).toBe(f.initialHead);
      return waitForStableValidation(validation, {
        isTTY: false, sleep: async () => {}, write: text => { f.logs.push(text); },
        run: (_executable, args) => {
          const path = `repos/fixture/a1/actions/runs/${validation.runId}`;
          if (args[1] === "-X" && args[2] === "POST" && args[3] === `${path}/rerun-failed-jobs`) {
            retryCalls.push(args); attempt += 1; return "";
          }
          if (args[1]?.includes("/jobs?")) return JSON.stringify([{ jobs: [{
            id: attempt, name: "Candidate / Validate sequential (darwin-node24, macos-15, 24)", status: "completed",
            conclusion: attempt === 1 ? "cancelled" : "success", steps: attempt === 1 ? [] : [{ status: "completed", conclusion: "success" }],
          }] }]);
          if (args[1]?.includes("/annotations")) return JSON.stringify([[{ annotation_level: "failure",
            message: "The job was not acquired by Runner of type hosted even after multiple attempts" }]]);
          if (args[1] === path) return JSON.stringify({ id: validation.runId, run_attempt: attempt,
            repository: { full_name: validation.repository }, path: ".github/workflows/release-candidate.yml", event: "workflow_dispatch",
            head_branch: "develop", head_sha: validation.source, display_title: `Stable candidate v${validation.version} fixture`,
            status: "completed", conclusion: attempt === 1 ? "failure" : "success" });
          throw new Error(`unexpected call ${args.join(" ")}`);
        },
      });
    });
    const draft = await prepare(f);
    expect(retryCalls).toHaveLength(1);
    const output = f.logs.join("\n");
    expect(count(output, editUrl(draft))).toBe(1);
    expect(output.indexOf("Hosted runner unavailable")).toBeLessThan(output.indexOf(editUrl(draft)));
    expect(output).toContain("choose Publish release");
    expect(f.errors).toEqual([]);
    expect(f.events.filter(event => event.startsWith("validation-dispatch:"))).toHaveLength(1);
  }, INTEGRATION_TIMEOUT);

  it.each([1, 2])("keeps mandatory Release listing failures blocking (read %s)", async failedRead => {
    const f = await fixture();
    useUnavailableHistory(f);
    const gh = f.runtime.gh;
    let reads = 0;
    f.runtime.gh = args => {
      if (args.includes("repos/fixture/a1/releases?per_page=100") && ++reads === failedRead) {
        throw new Error("mandatory Release state unavailable");
      }
      return gh(args);
    };
    expect(await main(["patch"], f.runtime)).toBe(1);
    expect(f.errors.join("\n")).toContain("mandatory Release state unavailable");
    expect(f.drafts).toEqual([]);
    expect(f.events.some(event => event.startsWith("validation-dispatch:"))).toBe(false);
    expect(f.logs.some(line => line.includes("choose Publish release"))).toBe(false);
  }, INTEGRATION_TIMEOUT);

  it("keeps unavailable npm state blocking despite optional history fallback", async () => {
    const f = await fixture();
    useUnavailableHistory(f);
    f.setRegistry(() => { throw new Error("registry state unavailable"); });
    expect(await main(["patch"], f.runtime)).toBe(1);
    expect(f.errors.join("\n")).toContain("registry state unavailable");
    expect(f.drafts).toEqual([]);
    expect(f.events.some(event => event.startsWith("validation-dispatch:"))).toBe(false);
  }, INTEGRATION_TIMEOUT);

  it("keeps inconsistent version declarations blocking despite optional history fallback", async () => {
    const f = await fixture();
    useUnavailableHistory(f);
    await writeFile(`${f.cwd}/package-lock.json`, JSON.stringify({ ...f.lock, version: "0.1.9-dev" }));
    expect(await main(["patch"], f.runtime)).toBe(1);
    expect(f.errors.join("\n")).toContain("must consistently declare");
    expect(f.drafts).toEqual([]);
    expect(f.events.some(event => event.startsWith("validation-dispatch:"))).toBe(false);
  }, INTEGRATION_TIMEOUT);

  it("reuses an edited draft without overwriting it and reports the reused validation", async () => {
    const f = await fixture();
    const draft = await prepare(f);
    draft.body = "## Fixes\n\n- Reviewed edit.\n";
    f.setDispatchValidation(() => ({ runId: 42, url: "https://github.com/fixture/a1/actions/runs/42", reused: true }));
    const before = f.logs.length;
    expect(await main(["patch"], f.runtime)).toBe(0);
    expect(f.drafts).toHaveLength(1);
    expect(f.drafts[0]!.body).toBe("## Fixes\n\n- Reviewed edit.\n");
    const output = f.logs.slice(before).join("\n");
    expect(count(output, editUrl(draft))).toBe(1);
    expect(output).toContain("[validation] 0.1.8 — run 42 (existing)");
  }, INTEGRATION_TIMEOUT);

  it("refreshes a draft bound to an older develop in place instead of requiring its deletion", async () => {
    const f = await fixture();
    const draft = await prepare(f);
    draft.body = "## Fixes\n\n- Edit for the superseded source.\n";
    const tree = f.git(["rev-parse", `${f.initialHead}^{tree}`], f.remote);
    const tip = f.git(["commit-tree", tree, "-p", f.initialHead, "-m", "fix after failed validation"], f.remote);
    f.git(["update-ref", "refs/heads/develop", tip, f.initialHead], f.remote);
    f.git(["pull", "-q", "--ff-only", "origin", "develop"]);
    const before = f.logs.length;
    expect(await main(["patch"], f.runtime)).toBe(0);
    expect(f.drafts).toHaveLength(1);
    expect(f.drafts[0]).toMatchObject({ id: draft.id, tag_name: "v0.1.8", name: "v0.1.8", target_commitish: tip, draft: true, prerelease: false });
    expect(f.drafts[0]!.body).not.toContain("Edit for the superseded source.");
    expect(f.events.filter(event => event.startsWith("draft-create:"))).toHaveLength(1);
    expect(f.events.filter(event => event.startsWith("draft-update:"))).toHaveLength(1);
    const output = f.logs.slice(before).join("\n");
    expect(output).toContain(`Refreshed the v0.1.8 draft from ${f.initialHead.slice(0, 12)} to ${tip.slice(0, 12)}`);
    expect(count(output, editUrl(draft))).toBe(1);
  }, INTEGRATION_TIMEOUT);

  it("refuses to refresh a stale Release that is not a stable draft", async () => {
    const f = await fixture();
    const draft = await prepare(f);
    draft.draft = false;
    const tree = f.git(["rev-parse", `${f.initialHead}^{tree}`], f.remote);
    const tip = f.git(["commit-tree", tree, "-p", f.initialHead, "-m", "advance"], f.remote);
    f.git(["update-ref", "refs/heads/develop", tip, f.initialHead], f.remote);
    f.git(["pull", "-q", "--ff-only", "origin", "develop"]);
    expect(await main(["patch"], f.runtime)).toBe(1);
    expect(f.drafts[0]!.target_commitish).toBe(f.initialHead);
    expect(f.events.some(event => event.startsWith("draft-update:"))).toBe(false);
    expect(f.errors.join("\n")).toContain("is not a replaceable stable draft");
  }, INTEGRATION_TIMEOUT);

  it("reports a validation dispatch failure after keeping the prepared draft", async () => {
    const f = await fixture();
    f.setDispatchValidation(() => { throw new Error("dispatch unavailable"); });
    expect(await main(["patch"], f.runtime)).toBe(1);
    expect(f.drafts).toHaveLength(1);
    expect(f.errors.join("\n")).toContain("dispatch unavailable");
  }, INTEGRATION_TIMEOUT);

  it("rejects the retired local approval form before GitHub or registry mutation", async () => {
    const f = await fixture();
    expect(await main(["patch", "--approve"], f.runtime)).toBe(2);
    expect(f.drafts).toEqual([]);
    expect(f.events).toEqual([]);
    expect(f.errors.join("\n")).toContain("choosing Publish release on that draft publishes npm");
  }, INTEGRATION_TIMEOUT);

  it.each(["not-semver"])("rejects invalid current version %s", async version => {
    const f = await fixture(version);
    expect(await main(["patch"], f.runtime)).toBe(2);
    expect(f.drafts).toEqual([]);
  }, INTEGRATION_TIMEOUT);

  it.each(["0.1.8-dev.5"])("refuses non-open develop version %s", async version => {
    const f = await fixture(version);
    expect(await main(["patch"], f.runtime)).toBe(1);
    expect(f.drafts).toEqual([]);
  }, INTEGRATION_TIMEOUT);

  it("rejects an explicit stable target below the open development core", async () => {
    const f = await fixture("0.2.2-dev");
    expect(await main(["0.2.1"], f.runtime)).toBe(2);
    expect(f.drafts).toEqual([]);
  }, INTEGRATION_TIMEOUT);

  it.each(["both", "application", "installer"])("refuses an existing stable npm identity: %s", async present => {
    const f = await fixture();
    useUnavailableHistory(f);
    f.setRegistry(name => present === "both" || (present === "application") === (name === f.manifest.name) ? { version: "0.1.8" } : null);
    expect(await main(["patch"], f.runtime)).toBe(1);
    expect(f.drafts).toEqual([]);
    expect(f.errors.join("\n")).toContain("stable versions are never republished");
  }, INTEGRATION_TIMEOUT);

  it.each(["dirty", "branch", "behind"])("checks preflight before draft mutation: %s", async failure => {
    const f = await fixture();
    useUnavailableHistory(f);
    if (failure === "dirty") await writeFile(`${f.cwd}/untracked.txt`, "preserve me");
    if (failure === "branch") f.git(["switch", "-c", "other"]);
    if (failure === "behind") {
      const tree = f.git(["rev-parse", `${f.initialHead}^{tree}`], f.remote);
      const tip = f.git(["commit-tree", tree, "-p", f.initialHead, "-m", "advance"], f.remote);
      f.git(["update-ref", "refs/heads/develop", tip, f.initialHead], f.remote);
    }
    expect(await main(["patch"], f.runtime)).toBe(1);
    expect(f.drafts).toEqual([]);
  }, INTEGRATION_TIMEOUT);

  it("refuses validation when develop advances after historical fallback", async () => {
    const f = await fixture();
    f.setReleaseChanges(async (base, source) => {
      const changes = await collectReleaseChanges(f.runtime.git, args => {
        if (args[0] === "repo") return "fixture/a1";
        throw new Error("history unavailable");
      }, base, source, { onWarning: f.runtime.log });
      const tree = f.git(["rev-parse", `${f.initialHead}^{tree}`], f.remote);
      const tip = f.git(["commit-tree", tree, "-p", f.initialHead, "-m", "advance during preparation"], f.remote);
      f.git(["update-ref", "refs/heads/develop", tip, f.initialHead], f.remote);
      return changes;
    });
    f.setDispatchValidation(() => { throw new Error("must not dispatch"); });
    expect(await main(["patch"], f.runtime)).toBe(1);
    expect(f.drafts).toEqual([]);
    expect(f.errors.join("\n")).toContain("refusing to substitute another commit");
  }, INTEGRATION_TIMEOUT);

  it("rechecks authoritative source after asynchronous registry lookups", async () => {
    const f = await fixture();
    let advanced = false;
    f.setRegistry(() => {
      if (!advanced) {
        advanced = true;
        const tree = f.git(["rev-parse", `${f.initialHead}^{tree}`], f.remote);
        const tip = f.git(["commit-tree", tree, "-p", f.initialHead, "-m", "advance during registry"], f.remote);
        f.git(["update-ref", "refs/heads/develop", tip, f.initialHead], f.remote);
      }
      return null;
    });
    expect(await main(["patch"], f.runtime)).toBe(1);
    expect(f.drafts).toEqual([]);
    expect(f.errors.join("\n")).toContain("refusing to substitute another commit");
  }, INTEGRATION_TIMEOUT);

  it("rejects a draft whose notes are unsafe", async () => {
    const f = await fixture();
    const draft = await prepare(f);
    draft.body = "<script>unsafe</script>";
    expect(await main(["patch"], f.runtime)).toBe(1);
    expect(f.drafts).toHaveLength(1);
  }, INTEGRATION_TIMEOUT);

  it("keeps the edited draft for this source and removes duplicate drafts of the same version", async () => {
    const f = await fixture();
    const draft = await prepare(f);
    draft.body = "## Fixes\n\n- Reviewed edit.\n";
    draft.updated_at = "2026-09-29T01:00:00Z";
    f.drafts.push(
      { ...draft, id: 2, body: "## Fixes\n\n- Older copy.\n", updated_at: "2026-09-28T00:00:00Z", html_url: "https://github.com/fixture/a1/releases/tag/untagged-2" },
      { ...draft, id: 3, tag_name: "untagged-87582e96", target_commitish: "a".repeat(40), html_url: "https://github.com/fixture/a1/releases/tag/untagged-87582e96" },
    );
    expect(await main(["patch"], f.runtime)).toBe(0);
    expect(f.drafts).toHaveLength(1);
    expect(f.drafts[0]).toMatchObject({ id: draft.id, tag_name: "v0.1.8", body: "## Fixes\n\n- Reviewed edit.\n" });
    expect(f.events.filter(event => event.startsWith("draft-delete:"))).toEqual(["draft-delete:v0.1.8", "draft-delete:untagged-87582e96"]);
    expect(f.logs.join("\n")).toContain("Removed a duplicate v0.1.8 draft (untagged-87582e96, aaaaaaaaaaaa)");
  }, INTEGRATION_TIMEOUT);

  it("adopts an untagged draft of the same version instead of creating another", async () => {
    const f = await fixture();
    const draft = await prepare(f);
    Object.assign(draft, { tag_name: "untagged-87582e96", target_commitish: "b".repeat(40) });
    const before = f.events.filter(event => event.startsWith("draft-create:")).length;
    expect(await main(["patch"], f.runtime)).toBe(0);
    expect(f.drafts).toHaveLength(1);
    expect(f.drafts[0]).toMatchObject({ id: draft.id, tag_name: "v0.1.8", name: "v0.1.8", target_commitish: f.initialHead });
    expect(f.events.filter(event => event.startsWith("draft-create:"))).toHaveLength(before);
  }, INTEGRATION_TIMEOUT);

  it("refuses an existing target tag without moving or deleting it", async () => {
    const f = await fixture();
    useUnavailableHistory(f);
    f.tagTarget();
    expect(await main(["patch"], f.runtime)).toBe(1);
    expect(f.drafts).toEqual([]);
    expect(f.git(["rev-parse", "refs/tags/v0.1.8^{commit}"], f.remote)).toBe(f.initialHead);
    expect(f.errors.join("\n")).toContain("stable preparation never deletes, moves, or reuses a release tag");
    expect(f.errors.join("\n")).toContain("gh workflow run release-tag-cleanup.yml -f version=0.1.8");
  }, INTEGRATION_TIMEOUT);

  it("creates and exactly reuses one non-auto-merged reopening pull request", async () => {
    const f = await fixture();
    const markdown = "## [0.1.8] - 2026-09-28\n\n### Fixed\n\n- Exact reviewed note.\n";
    const noteFile = `${f.directory}/approved-note.md`;
    await writeFile(noteFile, markdown);
    const digest = createHash("sha256").update(markdown).digest("hex");
    let pull: Record<string, unknown> | null = null;
    const execute = (executable: string, args: readonly string[]) => {
      if (executable === "git") return f.git(args);
      if (args[0] === "pr" && args[1] === "list") return JSON.stringify(pull === null ? [] : [pull]);
      if (args[0] === "pr" && args[1] === "create") {
        const branch = args[args.indexOf("--head") + 1]!;
        const head = f.git(["rev-parse", `refs/heads/${branch}`], f.remote);
        pull = { number: 41, url: "https://example.test/pull/41", state: "OPEN", headRefName: branch,
          headRefOid: head, baseRefName: "develop", isCrossRepository: false, autoMergeRequest: null };
        return String(pull.url);
      }
      if (args[0] === "pr" && args[1] === "view") return JSON.stringify(pull);
      throw new Error(`unexpected reopening command: ${executable} ${args.join(" ")}`);
    };
    const options = { cwd: f.cwd, run: execute, releaseVersion: "0.1.8", source: f.initialHead, digest, noteFile };
    await expect(prepareReopening(options)).resolves.toMatchObject({ number: 41, opening: "0.1.9-dev", reused: false });
    const head = String(pull!.headRefOid);
    expect(f.git(["diff", "--name-only", f.initialHead, head], f.remote).split("\n").sort()).toEqual([
      "docs/releases/0.1.8.md", "package-lock.json", "package.json", "packages/a1-install/package.json",
    ]);
    expect(`${f.git(["show", `${head}:docs/releases/0.1.8.md`], f.remote)}\n`).toBe(markdown);
    await expect(prepareReopening(options)).resolves.toMatchObject({ number: 41, head, reused: true });
    pull!.autoMergeRequest = { enabledAt: "now" };
    await expect(prepareReopening(options)).rejects.toThrow(/unexpected or changed reopening pull request/);
  }, INTEGRATION_TIMEOUT);

});

describe("changelog baseline from the published Release", () => {
  function advanceDevelop(f: Awaited<ReturnType<typeof fixture>>, parents: readonly string[], message: string) {
    const tree = f.git(["rev-parse", `${f.initialHead}^{tree}`], f.remote);
    return f.git(["commit-tree", tree, ...parents.flatMap(parent => ["-p", parent]), "-m", message], f.remote);
  }
  function publishDevelop(f: Awaited<ReturnType<typeof fixture>>, tip: string) {
    f.git(["update-ref", "refs/heads/develop", tip], f.remote);
    // Performance: keep the fetched fixture pack instead of inflating every object into a
    // separate Windows filesystem write. This changes storage, not the real fetch or history.
    f.git(["-c", "fetch.unpackLimit=1", "pull", "-q", "--ff-only", "origin", "develop"]);
  }

  it("ignores local tags, drafts, prereleases, deleted remote tags, and tags off the first-parent history", async () => {
    const f = await fixture();
    const side = advanceDevelop(f, [f.baselineHead], "side work");
    const merge = advanceDevelop(f, [f.initialHead, side], "merge side work");
    publishDevelop(f, merge);
    for (const [tag, commit] of [["v0.1.8", f.initialHead], ["v0.1.9", side], ["v0.1.11", merge], ["v0.1.12", merge]] as const) {
      f.git(["tag", tag, commit], f.remote);
    }
    // Invariant: v0.1.10 exists only locally, like a tag GitHub deleted with its Release; v0.2.0 is the stale target.
    f.git(["tag", "v0.1.10", merge]);
    f.git(["tag", "v0.2.0", merge]);
    f.published.push(
      { tag_name: "v0.1.8", draft: false, prerelease: false },
      { tag_name: "v0.1.9", draft: false, prerelease: false },
      { tag_name: "v0.1.10", draft: false, prerelease: false },
      { tag_name: "v0.1.11", draft: false, prerelease: true },
      { tag_name: "v0.1.12", draft: true, prerelease: false },
      { tag_name: "v0.2.1", draft: false, prerelease: false },
    );
    const ranges: string[] = [];
    f.setReleaseChanges(async (base, source) => { ranges.push(`${base}..${source}`); return []; });
    expect(await main(["minor"], f.runtime)).toBe(0);
    expect(ranges).toEqual([`${f.initialHead}..${merge}`]);
    expect(f.logs.join("\n")).toContain(`Changelog covers pull requests merged after v0.1.8 (${f.initialHead.slice(0, 12)}).`);
  }, INTEGRATION_TIMEOUT);

  it("fails before creating a draft when no published stable Release is a baseline", async () => {
    const f = await fixture();
    f.published.splice(0);
    expect(await main(["patch"], f.runtime)).toBe(1);
    expect(f.drafts).toEqual([]);
    expect(f.errors.join("\n")).toContain("the changelog baseline is missing");
  }, INTEGRATION_TIMEOUT);

  it("lists all 30 pull requests after the last Release despite a stale local target tag", async () => {
    const f = await fixture();
    // Performance: one real Git import builds the same 29 work/merge pairs; spawning 116
    // tree/commit commands and writing loose objects is not part of changelog behavior.
    const timestamp = Math.floor(Date.now() / 1000);
    const commit = (mark: number, message: string, parent: string, secondParent?: string) =>
      `commit refs/heads/fixture-history\nmark :${mark}\ncommitter Release Fixture <release@example.test> ${timestamp} +0000\ndata ${Buffer.byteLength(message)}\n${message}\nfrom ${parent}\n${secondParent ? `merge ${secondParent}\n` : ""}\n`;
    let stream = "";
    let parent = f.initialHead;
    for (let index = 2; index <= 30; index++) {
      const work = 2 * index - 3;
      const merge = work + 1;
      stream += commit(work, `work ${index}`, parent);
      stream += commit(merge, `Merge pull request #${index}`, parent, `:${work}`);
      stream += `get-mark :${merge}\n`;
      parent = `:${merge}`;
    }
    const merges = [f.initialHead, ...f.git(["fast-import", "--quiet", "--done"], f.remote, `${stream}done\n`).split(/\r?\n/u)];
    expect(merges).toHaveLength(30);
    const tip = merges.at(-1)!;
    publishDevelop(f, tip);
    // Invariant: this remains a real 58-commit DAG with 29 two-parent first-parent merges,
    // not a mocked log or a flattened chain that could miss first-parent traversal defects.
    expect(f.git(["rev-list", "--count", `${f.initialHead}..${tip}`])).toBe("58");
    const parents = f.git(["log", "--first-parent", "--format=%P", `${f.initialHead}..${tip}`]).split(/\r?\n/u);
    expect(parents).toHaveLength(29);
    expect(parents.every(line => line.split(" ").length === 2)).toBe(true);
    // Rationale: the first v0.1.8 publication attempt tagged a commit near the tip; GitHub deleted it, the clone kept it.
    f.git(["tag", "v0.1.8", merges[25]!]);
    const gh = (args: readonly string[]) => {
      if (args[0] === "repo") return "fixture/a1";
      const commit = /commits\/([a-f0-9]+)\/pulls$/u.exec(args.at(-1) ?? "")?.[1] ?? "";
      const number = merges.indexOf(commit) + 1;
      if (number < 1) throw new Error(`unexpected GitHub operation: ${args.join(" ")}`);
      return JSON.stringify([{ number, title: `Change ${number}`, html_url: `https://github.com/fixture/a1/pull/${number}`,
        merged_at: "2026-09-29T00:00:00Z", base: { ref: "develop" }, merge_commit_sha: commit }]);
    };
    const listed: number[] = [];
    f.setReleaseChanges(async (base, source) => {
      const changes = await collectReleaseChanges((args: readonly string[]) => f.git(args), gh, base, source);
      for (const change of changes) {
        if (change.number === undefined) throw new Error("expected exact PR evidence in this fixture");
        listed.push(change.number);
      }
      return changes;
    });
    expect(await main(["patch"], f.runtime)).toBe(0);
    expect(listed).toEqual(Array.from({ length: 30 }, (_, index) => index + 1));
  }, INTEGRATION_TIMEOUT);
});
