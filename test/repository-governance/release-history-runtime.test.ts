import { execFile, type ExecFileSyncOptionsWithStringEncoding } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createReleaseRuntime } from "../../scripts/release/release-workflow.mjs";

const executeSync = vi.hoisted(() => vi.fn<(command: string, args: readonly string[], options: ExecFileSyncOptionsWithStringEncoding) => string>());
vi.mock("node:child_process", async importOriginal => ({
  ...await importOriginal<typeof import("node:child_process")>(), execFileSync: executeSync,
}));
const execute = promisify(execFile);
const base = "a".repeat(40), currentSha = "b".repeat(40), originalSha = "c".repeat(40), tree = "d".repeat(40);
const title = "fix: preserve historical evidence (#873)";
const warning = "Warning: 1 commit lacks verified PR attribution; using a commit link in the changelog.";

function fixture() {
  const identity = { name: "Maintainer", email: "maintainer@example.com", date: "2026-11-06T17:21:01Z" };
  const current = { sha: currentSha, commit: { tree: { sha: tree }, message: title, author: { ...identity }, committer: { ...identity } }, parents: [{ sha: base }] };
  const original = { ...structuredClone(current), sha: originalSha };
  const pull = { number: 873, title, html_url: "https://github.com/acme/a1/pull/873", state: "closed", merged: true,
    merged_at: identity.date, merge_commit_sha: originalSha, base: { ref: "develop", repo: { full_name: "acme/a1" } } };
  const records = new Map<string, unknown>([
    ["repo", "acme/a1"], [`repos/acme/a1/commits/${currentSha}/pulls`, []],
    [`repos/acme/a1/commits/${currentSha}`, current], [`repos/acme/a1/commits/${originalSha}`, original], ["repos/acme/a1/pulls/873", pull],
  ]);
  executeSync.mockImplementation((command, args) => {
    if (command === "git") return args.includes("--first-parent") ? currentSha : title;
    if (command !== "gh") throw new Error("unexpected fixture command");
    const path = args[0] === "repo" ? "repo" : args.at(-1)!;
    if (!records.has(path)) throw new Error("unexpected fixture endpoint");
    const value = records.get(path);
    if (value instanceof Error) throw value;
    return path === "repo" ? String(value) : JSON.stringify(value);
  });
  const log = vi.fn();
  const runtime = createReleaseRuntime({ cwd: process.cwd(), log });
  return { runtime, records, current, original, pull, log };
}

beforeEach(() => { executeSync.mockReset(); });

describe("bounded quiet release history runtime", () => {
  it("captures every history query while retaining exact metadata and recovery", async () => {
    const f = fixture();
    await expect(f.runtime.releaseChanges(base, currentSha)).resolves.toEqual([{ number: f.pull.number, title, url: f.pull.html_url }]);
    const historyCalls = executeSync.mock.calls.filter(([command]) => command === "gh");
    expect(historyCalls).toHaveLength(5);
    for (const [, , options] of historyCalls) expect(options).toEqual({
      cwd: resolve(process.cwd()), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 30_000, maxBuffer: 16 * 1024 * 1024,
    });
    const commitCalls = historyCalls.filter(([, args]) => [currentSha, originalSha].some(sha => args.at(-1) === `repos/acme/a1/commits/${sha}`));
    expect(commitCalls).toHaveLength(2);
    for (const [, args] of commitCalls) expect(args).toContain("--jq");
    expect(f.log).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("Recovered historical PR #873"));
    expect(executeSync.mock.calls.find(([command]) => command === "git")?.[2]).toEqual({
      encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 8 * 1024 * 1024,
    });
  });

  it("keeps mandatory GitHub failures and subprocess defaults unchanged", () => {
    const f = fixture(), error = new Error("mandatory Release state unavailable");
    f.records.set("repos/acme/a1/releases", error);
    expect(() => f.runtime.gh(["api", "repos/acme/a1/releases"])).toThrow(error);
    expect(executeSync).toHaveBeenCalledExactlyOnceWith("gh", ["api", "repos/acme/a1/releases"], {
      cwd: resolve(process.cwd()), encoding: "utf8", stdio: ["ignore", "pipe", "inherit"],
    });
    expect(f.log).not.toHaveBeenCalled();
  });

  it.each(["ENOBUFS", "ETIMEDOUT", "EPIPE"])("summarizes %s at every optional evidence boundary without raw diagnostics or retries", async code => {
    const paths = [`repos/acme/a1/commits/${currentSha}/pulls`, `repos/acme/a1/commits/${currentSha}`,
      "repos/acme/a1/pulls/873", `repos/acme/a1/commits/${originalSha}`];
    for (const path of paths) {
      executeSync.mockClear();
      const f = fixture();
      f.records.set(path, Object.assign(new Error("write /dev/stdout: The pipe is being closed.\nsecret-token"), { code }));
      await expect(f.runtime.releaseChanges(base, currentSha)).resolves.toEqual([
        { commit: currentSha, title, url: `https://github.com/acme/a1/commit/${currentSha}` },
      ]);
      expect(f.log).toHaveBeenCalledExactlyOnceWith(warning);
      expect(executeSync.mock.calls.filter(([, args]) => args.at(-1) === path)).toHaveLength(1);
      for (const [command, , options] of executeSync.mock.calls) if (command === "gh") {
        expect(options).toMatchObject({ stdio: ["ignore", "pipe", "pipe"], timeout: 30_000, maxBuffer: 16 * 1024 * 1024 });
      }
    }
  });

  it("keeps missing repository identity mandatory even on the history reader", async () => {
    const f = fixture(), error = new Error("repository identity unavailable");
    f.records.set("repo", error);
    await expect(f.runtime.releaseChanges(base, currentSha)).rejects.toThrow(error);
    expect(f.log).not.toHaveBeenCalled();
    expect(executeSync.mock.calls).toHaveLength(1);
  });

  it("rejects malformed repository identity rather than counting it as a commit fallback", async () => {
    const f = fixture();
    f.records.set("repo", "not a repository");
    await expect(f.runtime.releaseChanges(base, currentSha)).rejects.toThrow("GitHub repository identity is invalid");
    expect(f.log).not.toHaveBeenCalled();
  });

  it("projects a patch-heavy response with the real gh jq evaluator before stdout hits 1 MiB", async () => {
    const f = fixture();
    f.current.parents.push({ sha: tree });
    f.original.parents.push({ sha: tree });
    await f.runtime.releaseChanges(base, currentSha);
    const args = executeSync.mock.calls.find(([command, arguments_]) => command === "gh" && arguments_.at(-1) === `repos/acme/a1/commits/${currentSha}`)![1];
    let payload = JSON.stringify({ ...f.current, files: [{ filename: "large.patch", patch: "x".repeat(2 * 1024 * 1024) }],
      stats: { total: 999 }, commit: { ...f.current.commit, verification: { signature: "unneeded signature" } } });
    expect(Buffer.byteLength(payload)).toBeGreaterThan(1024 * 1024);
    const requests: string[] = [];
    const server = createServer((request, response) => {
      requests.push(request.url!);
      response.writeHead(200, { "content-type": "application/json" });
      response.end(payload);
    });
    await mkdir(resolve(".artifacts"), { recursive: true });
    const root = await mkdtemp(resolve(".artifacts", "release-history-jq-"));
    try {
      await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("missing local fixture address");
      const url = `http://127.0.0.1:${address.port}/${args.at(-1)}`;
      // Security: no real GitHub credentials, user config, proxies, or remote API requests enter this fixture.
      const env: NodeJS.ProcessEnv = { HOME: root, USERPROFILE: root, GH_CONFIG_DIR: join(root, "gh"), GH_TOKEN: "local-fixture-only",
        GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1", GH_NO_EXTENSION_UPDATE_NOTIFIER: "1", NO_COLOR: "1" };
      for (const key of ["PATH", "Path", "SystemRoot", "SYSTEMROOT", "WINDIR"]) if (process.env[key]) env[key] = process.env[key];
      const options = { cwd: root, env, timeout: 10_000, maxBuffer: 1024 * 1024 };
      await expect(execute("gh", ["api", url], options)).rejects.toMatchObject({ code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" });
      const result = await execute("gh", [...args.slice(0, -1), url], options);
      expect(JSON.parse(result.stdout)).toEqual(f.current);
      expect(Buffer.byteLength(result.stdout)).toBeLessThan(4096);
      expect(result.stderr).toBe("");
      // Security: projection must not normalize malformed parent objects into a valid ordered array.
      const parents = { first: { sha: base }, second: { sha: tree } };
      payload = JSON.stringify({ ...f.current, parents });
      const malformed = JSON.parse((await execute("gh", [...args.slice(0, -1), url], options)).stdout);
      expect(malformed.parents).toEqual(parents);
      f.records.set(`repos/acme/a1/commits/${currentSha}`, malformed);
      f.log.mockClear();
      await expect(f.runtime.releaseChanges(base, currentSha)).resolves.toEqual([
        { commit: currentSha, title, url: `https://github.com/acme/a1/commit/${currentSha}` },
      ]);
      expect(f.log).toHaveBeenCalledExactlyOnceWith(warning);
      expect(requests).toEqual(Array(3).fill(`/${args.at(-1)}`));
    } finally {
      server.closeAllConnections();
      await new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done()));
      await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }, 30_000);
});
