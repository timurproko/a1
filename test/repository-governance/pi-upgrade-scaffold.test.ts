import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { changeId, renderUpgradeBody, renderUpgradeChange, renderUpgradeComment, renderUpgradeReport, UPGRADE_IMPLEMENTATION_ITEMS, type UpgradeReport } from "../../scripts/pi/pi-upgrade-report.mjs";
import { writeUpgradeScaffold } from "../../scripts/pi/pi-upgrade-scaffold.mjs";

const repository = fileURLToPath(new URL("../..", import.meta.url));
const specRelativePath = "openspec/specs/pi-upgrade-maintenance/spec.md";
let fixture: string;

async function maintainedSpec() {
  try {
    return await readFile(join(repository, specRelativePath), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    // Compatibility: the first spec is still a delta until delivery finalizes this linked change.
    return await readFile(join(repository, "openspec/changes/repair-pi-upgrade-proposal/specs/pi-upgrade-maintenance/spec.md"), "utf8");
  }
}

async function candidate() {
  // Invariant: a candidate branch can already pin newer packages while its main spec still records the base identity.
  const identity = /version `([^`]+)`, corresponding to upstream commit `([0-9a-f]{40})`/.exec(await maintainedSpec());
  if (!identity?.[1] || !identity[2]) throw new Error("maintained Pi spec must record a version and full upstream commit");
  return {
    repository: fixture,
    previous: { version: identity[1], commit: identity[2] },
    version: "99.0.0",
    commit: "f".repeat(40),
    date: "2026-12-12",
  };
}

async function seedSpec(text: string) {
  const path = join(fixture, specRelativePath);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
}

beforeEach(async () => {
  const artifacts = join(repository, ".artifacts");
  await mkdir(artifacts, { recursive: true });
  fixture = await mkdtemp(join(artifacts, "pi-upgrade-scaffold-"));
});

afterEach(async () => {
  await rm(fixture, { recursive: true, force: true });
});

describe("Pi upgrade scaffold filesystem boundary", () => {
  it("uses the actual maintained identity spec without the retired presentation spec and writes a complete change", async () => {
    const maintenanceSpec = await maintainedSpec();
    const input = await candidate();
    await seedSpec(maintenanceSpec);
    await expect(access(join(repository, "openspec/specs/owned-pi-ui-foundation/spec.md"))).rejects.toMatchObject({ code: "ENOENT" });
    await expect(access(join(fixture, "openspec/specs/owned-pi-ui-foundation/spec.md"))).rejects.toMatchObject({ code: "ENOENT" });

    await expect(writeUpgradeScaffold(input)).resolves.toBe(true);
    const root = `openspec/changes/${changeId(input.version)}`;
    expect((await readdir(join(fixture, root), { recursive: true })).map(path => path.replaceAll("\\", "/")).sort()).toEqual([
      ".openspec.yaml", "design.md", "proposal.md", "specs", "specs/pi-upgrade-maintenance", "specs/pi-upgrade-maintenance/spec.md", "tasks.md",
    ]);
    const expected = renderUpgradeChange({ ...input, maintenanceSpec });
    for (const [path, content] of Object.entries(expected)) {
      expect(await readFile(join(fixture, path), "utf8")).toBe(content);
    }
    const delta = await readFile(join(fixture, root, "specs/pi-upgrade-maintenance/spec.md"), "utf8");
    expect(delta).toContain("## MODIFIED Requirements\n\n### Requirement: A1 records its pinned Pi identity");
    expect(delta).toContain(`version \`${input.version}\``);
    expect(delta).toContain(`upstream commit \`${input.commit}\``);
    expect(delta).not.toContain(`\`${input.previous.version}\``);
    expect(delta).not.toContain(input.previous.commit);
    expect(delta).not.toContain("### Requirement: Pi upgrade drafts survive recorded compatibility failures");
    expect(await readFile(join(fixture, root, ".openspec.yaml"), "utf8")).toBe("schema: spec-driven\ncreated: 2026-12-12\n");
    expect(await readFile(join(fixture, root, "proposal.md"), "utf8")).toContain("- `pi-upgrade-maintenance`: the pinned Pi identity moves to 99.0.0.");
  });

  it.each(["complete", "partial"])("preserves a %s reviewer scaffold without even reading the maintained spec on refresh", async completeness => {
    const input = await candidate();
    const files = renderUpgradeChange({ ...input, maintenanceSpec: await maintainedSpec() });
    const reviewed = Object.fromEntries(Object.entries(files)
      .filter(([path]) => completeness === "complete" || path.endsWith("tasks.md"))
      .map(([path]) => [path, `reviewer-owned ${path}\n`]));
    for (const [path, content] of Object.entries(reviewed)) {
      await mkdir(dirname(join(fixture, path)), { recursive: true });
      await writeFile(join(fixture, path), content);
    }
    await expect(writeUpgradeScaffold(input)).resolves.toBe(false);
    for (const path of Object.keys(files)) {
      if (path in reviewed) expect(await readFile(join(fixture, path), "utf8")).toBe(reviewed[path]);
      else await expect(access(join(fixture, path))).rejects.toMatchObject({ code: "ENOENT" });
    }
  });

  it("retains failed and blocked evidence through scaffold generation without completing the draft outcomes", async () => {
    const input = await candidate();
    const conflicted = "src/integrations/pi/components/upstream/components/tree-selector.ts";
    const report: UpgradeReport = {
      ...input,
      steps: [
        { name: "evaluator", status: "failed", detail: "compile: TS4104 readonly string[]" },
        { name: "typecheck", status: "blocked", detail: `conflict markers remain in ${conflicted}` },
      ],
      merge: { clean: [], conflicted: [conflicted], unchanged: [], kept: [] },
      inventories: { reanchored: [], moved: [], orphaned: [], unmapped: [] },
      publicApi: null,
      features: null,
      compile: [{ path: "src/integrations/pi/components/dialog-select-list.ts", errors: 1, codes: ["TS4104"], first: "readonly string[] cannot be assigned to string[]" }],
      changelog: null,
      reviewItems: [`${conflicted}: 1 conflict hunk requires review`],
    };
    const original = structuredClone(report);
    await seedSpec(await maintainedSpec());
    await expect(writeUpgradeScaffold({ ...input, report })).resolves.toBe(true);
    expect(report).toEqual(original);

    const root = join(fixture, "openspec/changes", changeId(input.version));
    const design = await readFile(join(root, "design.md"), "utf8");
    expect(design).toContain(renderUpgradeReport(report));
    expect(design).toContain("FAIL evaluator: compile: TS4104 readonly string[]");
    expect(design).toContain(`BLOCKED typecheck: conflict markers remain in ${conflicted}`);
    expect(design).toContain(`- Review items:\n  - ${conflicted}: 1 conflict hunk requires review`);
    const tasks = await readFile(join(root, "tasks.md"), "utf8");
    const body = renderUpgradeBody(report);
    for (const [index, item] of UPGRADE_IMPLEMENTATION_ITEMS.entries()) {
      expect(body).toContain(`- [ ] ${item}`);
      expect(tasks).toContain(`- [ ] 2.${index + 1} ${item}`);
    }
    expect(body).not.toContain("- [x]");
    expect(body).not.toContain("Every automated gate passed");
    expect(body).toContain("1 automated gate failed (evaluator) and 1 is blocked by conflict markers (typecheck)");
    const comment = renderUpgradeComment(report, { date: input.date });
    expect(comment).toContain(renderUpgradeReport(report));
    expect(comment).toContain("Candidate compile: 1 error in 1 file");
    expect(comment).toContain("dialog-select-list.ts: 1 error (TS4104)");
  });

  it("does not silently invent a scaffold when the maintained spec is missing", async () => {
    const input = await candidate();
    await expect(writeUpgradeScaffold(input)).rejects.toMatchObject({ code: "ENOENT", path: join(fixture, specRelativePath) });
    await expect(access(join(fixture, "openspec/changes", changeId(input.version)))).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("reports a malformed maintained spec without leaving a partial change", async () => {
    const input = await candidate();
    await seedSpec("### Requirement: Unrelated\nText.\n");
    await expect(writeUpgradeScaffold(input)).rejects.toThrow("pi-upgrade-maintenance requirement naming the pin is missing");
    await expect(access(join(fixture, "openspec/changes", changeId(input.version)))).rejects.toMatchObject({ code: "ENOENT" });
  });
});
