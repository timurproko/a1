import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildReleaseNotesResource,
  MAX_RELEASE_NOTE_BYTES,
  nextStablePatchVersion,
  parseReleaseNote,
  releaseNotePath,
  renderReleaseNoteDraft,
  validateReleaseNotesResource,
} from "../../scripts/release/release-notes.mjs";
import { collectReleaseChanges } from "../../scripts/release/release-workflow.mjs";

const temporary: string[] = [];
afterEach(async () => Promise.all(temporary.splice(0).map(path => rm(path, { recursive: true, force: true }))));

async function notesDirectory(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), "a1-release-notes-"));
  temporary.push(path);
  return path;
}

describe("reviewed release-note documents", () => {
  it("parses one exact stable identity and normalizes bounded Markdown", () => {
    expect(parseReleaseNote("## [1.2.3] - 2026-09-28\r\n\r\n### Fixed\r\n\r\n- Fixed it\r\n", "1.2.3")).toEqual({
      version: "1.2.3",
      markdown: "## [1.2.3] - 2026-09-28\n\n### Fixed\n\n- Fixed it\n",
    });
    expect(releaseNotePath("1.2.3")).toBe("docs/releases/1.2.3.md");
  });

  it.each([
    ["redundant identity", "# A1 1.2.3\n\n- note\n"],
    ["empty body", "\n"],
    ["unsafe scheme", "- [run](javascript:alert)\n"],
    ["absolute path", "- [file](/etc/passwd)\n"],
    ["path escape", "- [file](../secret)\n"],
    ["HTML", "<script>alert(1)</script>\n"],
    ["control byte", "- bad\u0007value\n"],
    ["wrong changelog identity", "## [1.2.4] - 2026-09-28\n\n### Fixed\n\n- bad\n"],
    ["invalid changelog date", "## [1.2.3] - 2026-02-30\n\n### Fixed\n\n- bad\n"],
  ])("rejects %s", (_name, markdown) => {
    expect(() => parseReleaseNote(markdown, "1.2.3")).toThrow();
  });

  it("rejects an oversized note and invalid path versions", () => {
    expect(() => parseReleaseNote(`${"x".repeat(MAX_RELEASE_NOTE_BYTES + 1)}`, "1.2.3")).toThrow(/bounded|size/i);
    for (const version of ["1.2.3-dev", "01.2.3", "../1.2.3", "v1.2.3", "9007199254740992.0.0"]) {
      expect(() => releaseNotePath(version)).toThrow(/stable release-note version/i);
    }
  });

  it("derives exact patch successors without an installed semver runtime", () => {
    expect(nextStablePatchVersion("1.2.3")).toBe("1.2.4");
    expect(nextStablePatchVersion("0.0.9007199254740991")).toBe("0.0.9007199254740992");
    expect(() => nextStablePatchVersion("1.2.3-dev")).toThrow(/stable release-note version/i);
  });

  it("generates deterministic grouped, escaped, linked draft text", () => {
    const markdown = renderReleaseNoteDraft("2.0.0", [
      { number: 14, title: "docs: explain *advanced* [mode]", url: "https://github.com/acme/a1/pull/14" },
      { number: 11, title: "fix(parser): avoid a crash", url: "https://github.com/acme/a1/pull/11" },
      { number: 10, title: "feat!: replace old mode", url: "https://github.com/acme/a1/pull/10" },
      { number: 12, title: "feat(ui): add the route", url: "https://github.com/acme/a1/pull/12" },
      { number: 15, title: "add(cli): support aliases", url: "https://github.com/acme/a1/pull/15" },
      { number: 13, title: "chore(release): open 2.0.1-dev", url: "https://github.com/acme/a1/pull/13" },
    ], "2026-09-28");
    expect(markdown).toBe(`## [2.0.0] - 2026-09-28

### Breaking Changes

- replace old mode ([#10](https://github.com/acme/a1/pull/10))

### New Features

- add the route ([#12](https://github.com/acme/a1/pull/12))

### Added

- support aliases ([#15](https://github.com/acme/a1/pull/15))

### Changed

- explain \\*advanced\\* \\[mode\\] ([#14](https://github.com/acme/a1/pull/14))

### Fixed

- avoid a crash ([#11](https://github.com/acme/a1/pull/11))
`);
    expect(() => renderReleaseNoteDraft("2.0.0", [
      { number: 1, title: "feat: one", url: "https://github.com/acme/a1/pull/1" },
      { number: 1, title: "fix: duplicate", url: "https://github.com/acme/a1/pull/1" },
    ])).toThrow(/duplicate/i);
  });

  it("omits maintenance while retaining breaking changes and Pi upgrades", () => {
    const markdown = renderReleaseNoteDraft("2.0.0", [
      { number: 1, title: "chore(ci): tune validation", url: "https://github.com/acme/a1/pull/1" },
      { number: 2, title: "chore: refresh metadata", url: "https://github.com/acme/a1/pull/2" },
      { number: 3, title: "fix(regression): repair the 2026-10-02 full regression failure", url: "https://github.com/acme/a1/pull/3" },
      { number: 4, title: "chore(pi): upgrade pinned Pi to 0.99.2", url: "https://github.com/acme/a1/pull/4" },
      { number: 5, title: "upgrade(pi): upgrade pinned Pi to 0.99.3", url: "https://github.com/acme/a1/pull/5" },
      { number: 6, title: "chore(runtime)!: remove legacy startup support", url: "https://github.com/acme/a1/pull/6" },
      { number: 7, title: "fix(update): resolve bundled npm entry", url: "https://github.com/acme/a1/pull/7" },
      { number: 8, title: "docs(openspec): finalize release policy", url: "https://github.com/acme/a1/pull/8" },
    ], "2026-10-03");
    expect(markdown).toBe(`## [2.0.0] - 2026-10-03

### Breaking Changes

- remove legacy startup support ([#6](https://github.com/acme/a1/pull/6))

### Changed

- upgrade pinned Pi to 0.99.2 ([#4](https://github.com/acme/a1/pull/4))
- upgrade pinned Pi to 0.99.3 ([#5](https://github.com/acme/a1/pull/5))

### Fixed

- resolve bundled npm entry ([#7](https://github.com/acme/a1/pull/7))
`);
  });

  it("reports no user-facing changes when every merged pull request is filtered", () => {
    expect(renderReleaseNoteDraft("2.0.0", [
      { number: 1, title: "chore(ci): tune validation", url: "https://github.com/acme/a1/pull/1" },
      { number: 2, title: "fix(regression): repair the 2026-10-02 publish failure", url: "https://github.com/acme/a1/pull/2" },
      { number: 3, title: "docs(openspec): finalize it", url: "https://github.com/acme/a1/pull/3" },
      // Invariant: a nightly fix opened by the shared triage stays out of the notes, like the earlier generated repairs.
      { number: 4, title: "fix(ci): nightly failure 2026-10-02", url: "https://github.com/acme/a1/pull/4" },
    ], "2026-10-03")).toBe(`## [2.0.0] - 2026-10-03

### Changed

- No user-facing changes.
`);
  });

  it("renders mixed identities with PR-number order and first-parent fallback order", () => {
    const first = "b".repeat(40);
    const second = "c".repeat(64);
    const markdown = renderReleaseNoteDraft("2.0.0", [
      { commit: first, title: "chore: keep unresolved maintenance (#999)", url: `https://github.com/acme/a1/commit/${first}` },
      { number: 9, title: "docs: later PR", url: "https://github.com/acme/a1/pull/9" },
      { commit: second, title: "unknown subject", url: `https://github.com/acme/a1/commit/${second}` },
      { number: 8, title: "docs: earlier PR", url: "https://github.com/acme/a1/pull/8" },
      { number: 7, title: "chore: omit verified maintenance", url: "https://github.com/acme/a1/pull/7" },
    ], "2026-10-03");
    expect(markdown).toBe(`## [2.0.0] - 2026-10-03

### Changed

- earlier PR ([#8](https://github.com/acme/a1/pull/8))
- later PR ([#9](https://github.com/acme/a1/pull/9))
- keep unresolved maintenance &#40;#999&#41; ([${first.slice(0, 12)}](https://github.com/acme/a1/commit/${first}))
- unknown subject ([${second.slice(0, 12)}](https://github.com/acme/a1/commit/${second}))
`);
    expect(parseReleaseNote(markdown, "2.0.0").markdown).toBe(markdown);
  });

  it.each([
    "chore: unresolved metadata",
    "docs(openspec): unresolved finalization",
    "fix(regression): repair the 2026-10-02 publish failure",
    "feat!: breaking fallback",
    "feat: new fallback",
    "add: added fallback",
    "fix: fixed fallback",
    "\u0000\u0007\n\r\t",
    "fix: *text* [run](javascript:bad) <script> href=x src=y & > \\u0000 \\u001b[31m " + "x".repeat(400),
  ])("retains safe bounded fallback text for %s", subject => {
    const commit = "b".repeat(40);
    const markdown = renderReleaseNoteDraft("2.0.0", [{ commit, title: subject, url: `https://github.com/acme/a1/commit/${commit}` }]);
    expect(markdown).toContain(`[${commit.slice(0, 12)}](https://github.com/acme/a1/commit/${commit})`);
    expect(markdown).not.toContain("No user-facing changes");
    expect(markdown).not.toContain("<script>");
    expect(markdown).not.toContain("href=");
    expect(markdown).not.toMatch(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u);
    expect(markdown.length).toBeLessThan(800);
    expect(() => parseReleaseNote(markdown, "2.0.0")).not.toThrow();
    if (subject.startsWith("feat!:")) expect(markdown).toContain("### Breaking Changes");
    if (subject.includes("x".repeat(400))) expect(markdown).toContain("…");
  });

  it("rejects malformed, contradictory, or duplicate fallback identities", () => {
    const commit = "b".repeat(40);
    const entry = { commit, title: "fix: fallback", url: `https://github.com/acme/a1/commit/${commit}` };
    for (const invalid of [
      { ...entry, commit: "not-a-sha" },
      { ...entry, number: 1 },
      { ...entry, url: "javascript:bad" },
      { ...entry, url: "https://github.com/acme/a1/pull/1" },
      { ...entry, url: `https://github.com/acme/a1/commit/${"c".repeat(40)}` },
    ]) expect(() => renderReleaseNoteDraft("2.0.0", [invalid as typeof entry])).toThrow(/identity/i);
    expect(() => renderReleaseNoteDraft("2.0.0", [entry, entry])).toThrow(/duplicate release commit/);
  });

  it("requires an exact stable package to contain its reviewed note", async () => {
    const directory = await notesDirectory();
    await mkdir(join(directory, "dist", "features", "owned-ui", "resources"), { recursive: true });
    await writeFile(join(directory, "package.json"), JSON.stringify({ version: "1.2.3" }));
    const resourcePath = join(directory, "dist", "features", "owned-ui", "resources", "release-notes.json");
    await writeFile(resourcePath, JSON.stringify({ schema: "a1-release-notes-v1", releases: [] }));
    const script = resolve("scripts/release/validate-packaged-release-note.mjs");
    expect(spawnSync(process.execPath, [script], { cwd: directory, encoding: "utf8" }).status).toBe(1);
    await writeFile(resourcePath, JSON.stringify({
      schema: "a1-release-notes-v1",
      releases: [{ version: "1.2.3", markdown: "## Fixes\n\n- reviewed\n" }],
    }));
    await mkdir(join(directory, "docs", "releases"), { recursive: true });
    await writeFile(join(directory, "docs", "releases", "1.2.3.md"), "## Fixes\n\n- different\n");
    expect(spawnSync(process.execPath, [script], { cwd: directory, encoding: "utf8" }).status).toBe(1);
    await writeFile(join(directory, "docs", "releases", "1.2.3.md"), "## Fixes\n\n- reviewed\n");
    expect(spawnSync(process.execPath, [script], { cwd: directory, encoding: "utf8" }).status).toBe(0);
  });

  it("builds newest-first resources and rejects malformed file identities", async () => {
    const directory = await notesDirectory();
    await writeFile(join(directory, "1.2.3.md"), "## Fixes\n\n- older\n");
    await writeFile(join(directory, "2.0.0.md"), "## Features\n\n- newer\n");
    const resource = await buildReleaseNotesResource(directory);
    expect(resource.releases.map(release => release.version)).toEqual(["2.0.0", "1.2.3"]);
    expect(validateReleaseNotesResource(resource)).toEqual(resource);
    await writeFile(join(directory, "3.0.0.md"), "# A1 3.0.0\n\n- redundant identity\n");
    await expect(buildReleaseNotesResource(directory)).rejects.toThrow(/redundant A1 release heading/i);
  });
});

describe("merged pull-request release evidence", () => {
  const base = "a".repeat(40);
  const first = "b".repeat(40);
  const second = "c".repeat(40);

  it("collects unique merged PRs in first-parent order", async () => {
    const git = (args: readonly string[]) => args[0] === "log" ? `${first}\n${second}` : "";
    const records = new Map([
      [first, { number: 8, title: "feat: one", html_url: "https://github.com/acme/a1/pull/8", merged_at: "now", base: { ref: "develop" }, merge_commit_sha: first }],
      [second, { number: 9, title: "fix: two", html_url: "https://github.com/acme/a1/pull/9", merged_at: "now", base: { ref: "develop" }, merge_commit_sha: second }],
    ]);
    const gh = (args: readonly string[]) => args[0] === "repo" ? "acme/a1" : JSON.stringify([records.get(args.at(-1)!.split("/").at(-2)!)!]);
    await expect(collectReleaseChanges(git, gh, base, second)).resolves.toEqual([
      { number: 8, title: "feat: one", url: "https://github.com/acme/a1/pull/8" },
      { number: 9, title: "fix: two", url: "https://github.com/acme/a1/pull/9" },
    ]);
  });

  it("accepts an empty range and keeps commits with missing, ambiguous, or duplicate PR evidence", async () => {
    const repository = (args: readonly string[]) => args[0] === "repo" ? "acme/a1" : "[]";
    await expect(collectReleaseChanges(() => "", repository, base, second)).resolves.toEqual([]);
    const git = (args: readonly string[]) => args[0] === "log" ? first : "unresolved subject";
    const fallback = { commit: first, title: "unresolved subject", url: `https://github.com/acme/a1/commit/${first}` };
    await expect(collectReleaseChanges(git, repository, base, second)).resolves.toEqual([fallback]);

    const record = { number: 8, title: "feat: one", html_url: "https://github.com/acme/a1/pull/8", merged_at: "now", base: { ref: "develop" }, merge_commit_sha: first };
    const ambiguous = (args: readonly string[]) => args[0] === "repo" ? "acme/a1" : JSON.stringify([record, record]);
    await expect(collectReleaseChanges(git, ambiguous, base, second)).resolves.toEqual([fallback]);

    const duplicate = (args: readonly string[]) => args[0] === "repo" ? "acme/a1" : JSON.stringify([{ ...record, merge_commit_sha: args.at(-1)!.split("/").at(-2) }]);
    await expect(collectReleaseChanges(args => args[0] === "log" ? `${first}\n${second}` : "unresolved subject", duplicate, base, second)).resolves.toEqual([
      { number: record.number, title: record.title, url: record.html_url },
      { ...fallback, commit: second, url: `https://github.com/acme/a1/commit/${second}` },
    ]);
  });
});
