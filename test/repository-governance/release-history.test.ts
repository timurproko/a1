import { describe, expect, it, vi } from "vitest";
import { collectReleaseChanges } from "../../scripts/release/release-workflow.mjs";
import { createReleaseHistoryResolver } from "../../scripts/release/release-history.mjs";

const base = "a".repeat(40);
const currentSha = "b".repeat(40);
const originalSha = "c".repeat(40);
const nextSha = "d".repeat(40);
const nextOriginalSha = "e".repeat(40);
const tree = "f".repeat(40);
const singleFallbackWarning = "Warning: 1 commit lacks verified PR attribution; using a commit link in the changelog.";
const attribution = "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>";
const message = "chore(ci): right-size validation (#873)\n\n* first change\n\n* second change\n\nCo-authored-by: Human <human@example.com>";

function commit(sha: string, text = message, parent = base) {
  const identity = { name: "Maintainer", email: "maintainer@example.com", date: "2026-11-06T17:21:01Z" };
  return { sha, commit: { tree: { sha: tree }, message: text, author: { ...identity }, committer: { ...identity } }, parents: [{ sha: parent }] };
}
function fixture() {
  const current = commit(currentSha);
  const original = commit(originalSha, message.replace("* second change", `${attribution}\n\n* second change`));
  const pull = { number: 873, title: "chore(ci): right-size validation", html_url: "https://github.com/acme/a1/pull/873",
    state: "closed", merged: true, merged_at: "2026-11-06T17:21:01Z", merge_commit_sha: originalSha,
    base: { ref: "develop", repo: { full_name: "acme/a1" } } };
  const records = new Map<string, unknown>([
    [`commits/${currentSha}/pulls`, []], [`commits/${currentSha}`, current], [`commits/${originalSha}`, original], ["pulls/873", pull],
  ]);
  const gh = vi.fn((args: readonly string[]): string => {
    if (args[0] === "repo") return "acme/a1";
    const path = args.at(-1)!.replace("repos/acme/a1/", "");
    if (!records.has(path)) throw new Error("Unavailable fixture evidence");
    return JSON.stringify(records.get(path));
  });
  const onRecovery = vi.fn();
  const onWarning = vi.fn();
  const git = vi.fn((args: readonly string[]) => args[0] === "log" ? currentSha : current.commit.message.split("\n")[0]!);
  const collect = (commits = currentSha) => collectReleaseChanges(
    args => args[0] === "log" ? commits : git(args), gh, base, nextSha, { onRecovery, onWarning },
  );
  const recover = () => createReleaseHistoryResolver(gh, "acme/a1")(currentSha);
  const fallback = () => ({ commit: currentSha, title: current.commit.message.split("\n")[0], url: `https://github.com/acme/a1/commit/${currentSha}` });
  return { current, original, pull, records, gh, git, onRecovery, onWarning, collect, recover, fallback };
}

describe("verified historical release PR recovery", () => {
  it("keeps exact associations on the existing path without metadata reads", async () => {
    const f = fixture();
    f.records.set(`commits/${currentSha}/pulls`, [{ ...f.pull, merge_commit_sha: currentSha }]);
    await expect(f.collect()).resolves.toEqual([{ number: 873, title: f.pull.title, url: f.pull.html_url }]);
    expect(f.gh).toHaveBeenCalledTimes(2);
    expect(f.onRecovery).not.toHaveBeenCalled();
    expect(f.onWarning).not.toHaveBeenCalled();
  });

  it("recovers the observed attribution-only rewrite, including nested squash attribution", async () => {
    const f = fixture();
    f.original.commit.message = message.replace("* second change", `${Array(5).fill(`${attribution}\n`).join("\n")}\n* second change`);
    await expect(f.collect()).resolves.toEqual([{ number: 873, title: f.pull.title, url: f.pull.html_url }]);
    expect(f.onRecovery).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("Recovered historical PR #873"));
    expect(f.onWarning).not.toHaveBeenCalled();
  });

  it("accepts signature-only metadata differences without trusting the signature", async () => {
    const f = fixture();
    f.original.commit.message = f.current.commit.message;
    Object.assign(f.original.commit, { verification: { verified: true, signature: "historical signature" } });
    Object.assign(f.current.commit, { verification: { verified: false, signature: null } });
    await expect(f.collect()).resolves.toHaveLength(1);
  });

  it("carries only proven ordered parent equivalence through a rewritten chain", async () => {
    const f = fixture();
    const nextMessage = "fix: descendant (#874)";
    f.records.set(`commits/${nextSha}/pulls`, []);
    f.records.set(`commits/${nextSha}`, commit(nextSha, nextMessage, currentSha));
    f.records.set(`commits/${nextOriginalSha}`, commit(nextOriginalSha, nextMessage, originalSha));
    f.records.set("pulls/874", { ...f.pull, number: 874, html_url: "https://github.com/acme/a1/pull/874", merge_commit_sha: nextOriginalSha });
    await expect(f.collect(`${currentSha}\n${nextSha}`)).resolves.toHaveLength(2);
    expect(f.onRecovery).toHaveBeenCalledTimes(2);
    await expect(f.collect(nextSha)).resolves.toEqual([{ ...f.fallback(), commit: nextSha, url: `https://github.com/acme/a1/commit/${nextSha}` }]);
    expect(f.onWarning).toHaveBeenCalledOnce();
  });

  const refusals: readonly [string, (f: ReturnType<typeof fixture>) => void, string][] = [
    ["tree", f => { f.original.commit.tree.sha = base; }, "tree differs"],
    ["author name", f => { f.original.commit.author.name = "Other"; }, "author identity"],
    ["author email", f => { f.original.commit.author.email = "other@example.com"; }, "author identity"],
    ["author date", f => { f.original.commit.author.date = "2026-11-07T17:21:01Z"; }, "author identity"],
    ["committer", f => { f.original.commit.committer.email = "other@example.com"; }, "committer identity"],
    ["committer date", f => { f.original.commit.committer.date = "2026-11-07T17:21:01Z"; }, "committer identity"],
    ["parent", f => { f.original.parents[0]!.sha = nextSha; }, "ordered parents"],
    ["parent order", f => { f.original.parents.push({ sha: nextSha }); f.current.parents = [...f.original.parents].reverse(); }, "ordered parents"],
    ["message", f => { f.original.commit.message += "\nOther change"; }, "message differs"],
    ["human attribution", f => { f.current.commit.message = message.replace("Co-authored-by: Human <human@example.com>", ""); }, "message differs"],
    ["unknown automation attribution", f => { f.original.commit.message += "\nCo-authored-by: Copilot <unrecognized@example.com>"; }, "message differs"],
    ["missing reference", f => { f.current.commit.message = "chore: no hint"; }, "no unique terminal"],
    ["ambiguous reference", f => { f.current.commit.message = "chore: two (#872) (#873)"; }, "no unique terminal"],
    ["unmerged PR", f => { f.pull.merged = false; }, "not a merged PR"],
    ["open PR", f => { f.pull.state = "open"; }, "not a merged PR"],
    ["foreign branch", f => { f.pull.base.ref = "master"; }, "not a merged PR"],
    ["foreign repository", f => { f.pull.base.repo.full_name = "other/a1"; }, "not a merged PR"],
    ["wrong PR number", f => { f.pull.number = 999; }, "not a merged PR"],
    ["wrong URL", f => { f.pull.html_url = "https://github.com/other/a1/pull/873"; }, "not a merged PR"],
    ["missing commit", f => { f.records.delete(`commits/${originalSha}`); }, "unavailable"],
    ["missing identity", f => { f.current.commit.author.email = ""; }, "missing commit identity"],
    ["malformed commit", f => { f.current.sha = originalSha; }, "invalid historical commit"],
  ];
  it.each(refusals)("refuses PR enrichment but retains the commit for %s", async (_name, mutate, reason) => {
    const f = fixture(); mutate(f);
    expect(f.recover).toThrow(reason);
    await expect(f.collect()).resolves.toEqual([f.fallback()]);
    expect(f.onRecovery).not.toHaveBeenCalled();
    expect(f.onWarning).toHaveBeenCalledExactlyOnceWith(singleFallbackWarning);
    expect(f.git).toHaveBeenCalledWith(["show", "-s", "--format=%s", currentSha]);
  });

  it.each([undefined, "not-json", { message: "not a PR list" }])("retains local history when association evidence is unavailable or malformed: %s", async evidence => {
    const f = fixture();
    if (evidence === undefined) f.records.delete(`commits/${currentSha}/pulls`);
    else f.records.set(`commits/${currentSha}/pulls`, evidence);
    await expect(f.collect()).resolves.toEqual([f.fallback()]);
    expect(f.gh).toHaveBeenCalledTimes(2);
    expect(f.onRecovery).not.toHaveBeenCalled();
    expect(f.onWarning).toHaveBeenCalledOnce();
  });

  it.each(["tree", "message", "author", "committer", "parents"])("refuses projected evidence missing %s", async field => {
    const f = fixture();
    f.records.set(`commits/${currentSha}`, field === "parents"
      ? { ...f.current, parents: null }
      : { ...f.current, commit: { ...f.current.commit, [field]: null } });
    await expect(f.collect()).resolves.toEqual([f.fallback()]);
    expect(f.onRecovery).not.toHaveBeenCalled();
    expect(f.onWarning).toHaveBeenCalledExactlyOnceWith(singleFallbackWarning);
  });

  it("sanitizes raw API failures and requires no further GitHub calls for fallback", async () => {
    const f = fixture();
    const gh = vi.fn((args: readonly string[]) => {
      if (args[0] === "repo") return "acme/a1";
      throw new Error("secret-token\\nresponse body\\x1b[31m");
    });
    await expect(collectReleaseChanges(f.git, gh, base, nextSha, { onWarning: f.onWarning })).resolves.toEqual([f.fallback()]);
    expect(gh).toHaveBeenCalledTimes(2);
    expect(f.onWarning).toHaveBeenCalledExactlyOnceWith(singleFallbackWarning);
  });

  it("does not recover ambiguous exact associations", async () => {
    const f = fixture();
    const direct = { ...f.pull, merge_commit_sha: currentSha };
    f.records.set(`commits/${currentSha}/pulls`, [direct, direct]);
    await expect(f.collect()).resolves.toEqual([f.fallback()]);
    expect(f.onWarning).toHaveBeenCalledExactlyOnceWith(singleFallbackWarning);
    expect(f.gh).toHaveBeenCalledTimes(2);
  });

  it("represents a second commit attributed to an already-used PR with its own SHA", async () => {
    const f = fixture();
    f.records.set(`commits/${nextSha}/pulls`, [{ ...f.pull, merge_commit_sha: nextSha }]);
    await expect(f.collect(`${currentSha}\n${nextSha}`)).resolves.toEqual([
      { number: f.pull.number, title: f.pull.title, url: f.pull.html_url },
      { ...f.fallback(), commit: nextSha, url: `https://github.com/acme/a1/commit/${nextSha}` },
    ]);
    expect(f.onWarning).toHaveBeenCalledExactlyOnceWith(singleFallbackWarning);
  });

  it("keeps an empty range silent", async () => {
    const f = fixture();
    await expect(f.collect("")).resolves.toEqual([]);
    expect(f.onWarning).not.toHaveBeenCalled();
    expect(f.onRecovery).not.toHaveBeenCalled();
    expect(f.gh).toHaveBeenCalledTimes(1);
  });

  it("summarizes a large fallback range once after collecting every commit", async () => {
    const f = fixture();
    const commits = Array.from({ length: 98 }, (_, index) => (index + 1).toString(16).padStart(40, "0"));
    f.onWarning.mockImplementation(() => {
      expect(f.git).toHaveBeenCalledTimes(commits.length);
    });
    await expect(f.collect(commits.join("\n"))).resolves.toEqual(commits.map(sha => ({
      ...f.fallback(), commit: sha, url: `https://github.com/acme/a1/commit/${sha}`,
    })));
    expect(f.onWarning).toHaveBeenCalledExactlyOnceWith("Warning: 98 commits lack verified PR attribution; using commit links in the changelog.");
    expect(f.onRecovery).not.toHaveBeenCalled();
    expect(f.gh).toHaveBeenCalledTimes(commits.length + 1);
  });

  it("counts mixed fallback reasons without counting exact or recovered PRs", async () => {
    const f = fixture();
    const exactSha = "1".repeat(40);
    const exact = { ...f.pull, number: 874, html_url: "https://github.com/acme/a1/pull/874", merge_commit_sha: exactSha };
    f.records.set(`commits/${exactSha}/pulls`, [exact]);
    // Invariant: failed and malformed association responses contribute to the same fallback count.
    f.records.set(`commits/${nextOriginalSha}/pulls`, { message: "not a PR list" });
    await expect(f.collect(`${currentSha}\n${nextSha}\n${exactSha}\n${nextOriginalSha}`)).resolves.toEqual([
      { number: f.pull.number, title: f.pull.title, url: f.pull.html_url },
      { ...f.fallback(), commit: nextSha, url: `https://github.com/acme/a1/commit/${nextSha}` },
      { number: exact.number, title: exact.title, url: exact.html_url },
      { ...f.fallback(), commit: nextOriginalSha, url: `https://github.com/acme/a1/commit/${nextOriginalSha}` },
    ]);
    expect(f.onWarning).toHaveBeenCalledExactlyOnceWith("Warning: 2 commits lack verified PR attribution; using commit links in the changelog.");
    expect(f.onRecovery).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("Recovered historical PR #873"));
  });

  it("resets the fallback count between collections", async () => {
    const f = fixture();
    f.records.delete(`commits/${currentSha}/pulls`);
    await expect(f.collect(`${currentSha}\n${nextSha}`)).resolves.toHaveLength(2);
    await expect(f.collect(currentSha)).resolves.toEqual([f.fallback()]);
    await expect(f.collect("")).resolves.toEqual([]);
    expect(f.onWarning).toHaveBeenCalledTimes(2);
    expect(f.onWarning).toHaveBeenNthCalledWith(1, "Warning: 2 commits lack verified PR attribution; using commit links in the changelog.");
    expect(f.onWarning).toHaveBeenNthCalledWith(2, singleFallbackWarning);
  });

  it("does not report a completed count when a later local Git read fails", async () => {
    const f = fixture();
    f.records.delete(`commits/${currentSha}/pulls`);
    f.git.mockImplementation(args => {
      if (args.at(-1) === nextSha) throw new Error("local object missing");
      return f.current.commit.message.split("\n")[0]!;
    });
    await expect(f.collect(`${currentSha}\n${nextSha}`)).rejects.toThrow("local object missing");
    expect(f.git).toHaveBeenCalledWith(["show", "-s", "--format=%s", currentSha]);
    expect(f.onWarning).not.toHaveBeenCalled();
  });

  it.each(["not-a-sha", `${currentSha}\n${currentSha}`])("rejects invalid local history: %s", async commits => {
    await expect(fixture().collect(commits)).rejects.toThrow("local release history");
  });

  it("does not hide a local Git failure inside optional enrichment", async () => {
    const f = fixture();
    f.records.delete(`commits/${currentSha}`);
    f.git.mockImplementation(() => { throw new Error("local object missing"); });
    await expect(f.collect()).rejects.toThrow("local object missing");
    expect(f.onWarning).not.toHaveBeenCalled();
  });

  it("does not let a failed proof establish parent equivalence for later commits", async () => {
    const f = fixture();
    f.original.commit.tree.sha = base;
    f.records.set(`commits/${nextSha}/pulls`, []);
    f.records.set(`commits/${nextSha}`, commit(nextSha, "fix: descendant (#874)", currentSha));
    f.records.set(`commits/${nextOriginalSha}`, commit(nextOriginalSha, "fix: descendant (#874)", originalSha));
    f.records.set("pulls/874", { ...f.pull, number: 874, html_url: "https://github.com/acme/a1/pull/874", merge_commit_sha: nextOriginalSha });
    await expect(f.collect(`${currentSha}\n${nextSha}`)).resolves.toEqual([
      f.fallback(), { ...f.fallback(), commit: nextSha, url: `https://github.com/acme/a1/commit/${nextSha}` },
    ]);
    expect(f.onRecovery).not.toHaveBeenCalled();
    expect(f.onWarning).toHaveBeenCalledExactlyOnceWith("Warning: 2 commits lack verified PR attribution; using commit links in the changelog.");
  });
});
