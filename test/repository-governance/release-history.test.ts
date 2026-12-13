import { describe, expect, it, vi } from "vitest";
import { collectReleaseChanges } from "../../scripts/release/release-workflow.mjs";

const base = "a".repeat(40);
const currentSha = "b".repeat(40);
const originalSha = "c".repeat(40);
const nextSha = "d".repeat(40);
const nextOriginalSha = "e".repeat(40);
const tree = "f".repeat(40);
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
  const collect = (commits = currentSha) => collectReleaseChanges(() => commits, gh, base, nextSha, { onRecovery });
  return { current, original, pull, records, gh, onRecovery, collect };
}

describe("verified historical release PR recovery", () => {
  it("keeps exact associations on the existing path without metadata reads", async () => {
    const f = fixture();
    f.records.set(`commits/${currentSha}/pulls`, [{ ...f.pull, merge_commit_sha: currentSha }]);
    await expect(f.collect()).resolves.toEqual([{ number: 873, title: f.pull.title, url: f.pull.html_url }]);
    expect(f.gh).toHaveBeenCalledTimes(2);
    expect(f.onRecovery).not.toHaveBeenCalled();
  });

  it("recovers the observed attribution-only rewrite, including nested squash attribution", async () => {
    const f = fixture();
    f.original.commit.message = message.replace("* second change", `${Array(5).fill(`${attribution}\n`).join("\n")}\n* second change`);
    await expect(f.collect()).resolves.toEqual([{ number: 873, title: f.pull.title, url: f.pull.html_url }]);
    expect(f.onRecovery).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("Recovered historical PR #873"));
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
    await expect(f.collect(nextSha)).rejects.toThrow("ordered parents differ");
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
  it.each(refusals)("rejects mismatched or unavailable %s", async (_name, mutate, reason) => {
    const f = fixture(); mutate(f);
    await expect(f.collect()).rejects.toThrow(reason);
    expect(f.onRecovery).not.toHaveBeenCalled();
  });

  it("does not recover malformed association evidence", async () => {
    const f = fixture();
    f.records.set(`commits/${currentSha}/pulls`, { message: "not a PR list" });
    await expect(f.collect()).rejects.toThrow("invalid merged pull request association evidence");
    expect(f.gh).toHaveBeenCalledTimes(2);
    expect(f.onRecovery).not.toHaveBeenCalled();
  });

  it("does not recover ambiguous exact associations", async () => {
    const f = fixture();
    const direct = { ...f.pull, merge_commit_sha: currentSha };
    f.records.set(`commits/${currentSha}/pulls`, [direct, direct]);
    await expect(f.collect()).rejects.toThrow("2 unique merged");
    expect(f.gh).toHaveBeenCalledTimes(2);
  });

  it("keeps duplicate PR rejection after successful historical proof", async () => {
    const f = fixture();
    await expect(f.collect(`${currentSha}\n${currentSha}`)).rejects.toThrow("appears more than once");
    expect(f.gh.mock.calls.filter(([args]) => args.at(-1) === `repos/acme/a1/commits/${originalSha}`)).toHaveLength(1);
  });
});
