import { chmod, copyFile, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { delimiter, join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { pauseCheckoutMetadata } from "../../../../src/foundation/lifecycle/index.js";
import { PRODUCT_IDENTITY } from "../../../../src/product-identity.js";
import { readPullRequest } from "../../../../src/integrations/pi/engine/repository-pr.js";
import { RepositoryMetadataPoller } from "../../../../src/integrations/pi/engine/repository-metadata.js";
import {
  readPullRequestFromGitHub,
} from "../../../../src/integrations/pi/engine/repository-pr-rest.js";

const BRANCH = "feature/show-pr-id-status-bar";
const REPOSITORY = { owner: "timurproko", repository: "a1" } as const;

const payload = (overrides: Record<string, unknown> = {}) => JSON.stringify({
  number: 540,
  url: "https://github.com/timurproko/a1/pull/540",
  state: "OPEN",
  headRefName: BRANCH,
  ...overrides,
});

const restPull = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  number: 540,
  html_url: "https://github.com/timurproko/a1/pull/540",
  state: "open",
  merged_at: null,
  head: { ref: BRANCH, repo: { full_name: "timurproko/a1" } },
  base: { repo: { full_name: "timurproko/a1" } },
  ...overrides,
});

const response = (value: unknown, status = 200): Response => new Response(JSON.stringify(value), {
  status,
  headers: { "content-type": "application/json" },
});

/** The branch pull request a GitHub CLI payload yields, read through the development preview path. */
const fromCliPayload = (stdout: string) => readPullRequest("ignored", BRANCH, new AbortController().signal,
  { [PRODUCT_IDENTITY.environment.prFooterPreview]: stdout });

/** The branch pull request the REST fallback yields for an origin remote and a response body. */
function fromRest(remote: string, body: unknown = [restPull()]) {
  const fetcher = vi.fn(async (_input: string | URL, _init?: RequestInit): Promise<Response> => response(body));
  const result = readPullRequestFromGitHub("repo", BRANCH, new AbortController().signal, {}, { readOriginUrl: async () => remote, fetch: fetcher });
  return { fetcher, result };
}

describe("branch pull request metadata", () => {
  it.each(["OPEN", "MERGED"])("accepts an exact %s branch association and canonical GitHub URL", async state => {
    await expect(fromCliPayload(payload({ state }))).resolves.toEqual({
      number: 540,
      url: "https://github.com/timurproko/a1/pull/540",
    });
  });

  it("keeps the checkout-relative gh shim fenced through cancellation and poller disposal", async () => {
    const scratch = resolve(".artifacts");
    await mkdir(scratch, { recursive: true });
    const root = await realpath(await mkdtemp(join(scratch, "pr-lookup-")));
    const bin = join(root, "bin"), task = join(root, "slot");
    const marker = join(root, "child.json"), release = join(root, "release");
    const id = "pr-shim-fixture";
    let sessionId = id;
    const lookupFinished = Promise.withResolvers<Awaited<ReturnType<typeof readPullRequest>>>();
    const poller = new RepositoryMetadataPoller({
      gitBranchReader: async () => BRANCH,
      pullRequestProbe: async (cwd, branch, signal) => {
        const result = await readPullRequest(cwd, branch, signal, {});
        lookupFinished.resolve(result);
        return result;
      },
    }, {
      bindingGeneration: () => 1, sessionIdentity: () => ({ sessionId, sessionFile: undefined }),
      fallbackCwd: () => task, disposed: () => false, changed: () => {},
    });
    let disposal: Promise<void> | undefined;
    let fence: ReturnType<typeof pauseCheckoutMetadata> | undefined;
    try {
      await mkdir(bin); await mkdir(task);
      const gh = join(bin, process.platform === "win32" ? "gh.exe" : "gh");
      await copyFile(process.execPath, gh); await chmod(gh, 0o755);
      await writeFile(join(task, "package.json"), '{"type":"commonjs"}');
      const childScript = `
        const fs = require('node:fs');
        const [marker, release, args] = process.argv.slice(1);
        fs.writeFileSync(marker + '.tmp', JSON.stringify({ pid: process.pid, cwd: process.cwd(), args: JSON.parse(args) }));
        fs.renameSync(marker + '.tmp', marker);
        const tick = setInterval(() => { if (fs.existsSync(release)) clearInterval(tick); }, 15);
        setTimeout(() => clearInterval(tick), 10000).unref();
      `;
      await writeFile(join(task, "pr"), `
        const { execFileSync } = require('node:child_process');
        execFileSync(process.execPath, ['-e', ${JSON.stringify(childScript)}, ${JSON.stringify(marker)}, ${JSON.stringify(release)}, JSON.stringify(process.argv.slice(2))]);
        console.log(${JSON.stringify(payload())});
      `);
      vi.stubEnv("PATH", `${bin}${delimiter}${process.env.PATH ?? ""}`);
      poller.start();
      const actual = await vi.waitFor(async () => JSON.parse(await readFile(marker, "utf8")) as { pid: number; cwd: string; args: string[] });
      expect(await realpath(actual.cwd)).toBe(task);
      expect(actual.args).toEqual(["view", "--json", "number,url,state,headRefName"]);
      fence = pauseCheckoutMetadata(id);
      sessionId = "replacement-session";
      poller.reset();
      let disposed = false;
      disposal = poller.dispose().then(() => { disposed = true; });
      await expect(lookupFinished.promise).resolves.toBeNull();
      const drainSignal = new AbortController().signal;
      await expect(fence.drain(drainSignal, 30)).rejects.toThrow(/pull-request probe \(gh(?:\.exe)? PID/u);
      expect(process.kill(actual.pid, 0)).toBe(true);
      expect(disposed).toBe(false);
      await writeFile(release, "");
      await Promise.all([fence.drain(drainSignal), disposal]);
      expect(() => process.kill(actual.pid, 0)).toThrow();
    } finally {
      await writeFile(release, "");
      await (disposal ?? poller.dispose());
      fence ??= pauseCheckoutMetadata(id);
      try { await fence.drain(new AbortController().signal); }
      finally { fence.resume(); vi.unstubAllEnvs(); await rm(root, { force: true, recursive: true, maxRetries: 5 }); }
    }
  }, 15_000);

  it("uses a validated merged development preview without invoking discovery", async () => {
    const executeGh = vi.fn(async () => null);
    await expect(readPullRequest(
      "ignored",
      BRANCH,
      new AbortController().signal,
      { [PRODUCT_IDENTITY.environment.prFooterPreview]: payload({ state: "MERGED" }) },
      { executeGh },
    )).resolves.toEqual({ number: 540, url: "https://github.com/timurproko/a1/pull/540" });
    expect(executeGh).not.toHaveBeenCalled();
  });

  it.each([
    ["malformed JSON", "{"],
    ["closed PR", payload({ state: "CLOSED" })],
    ["mismatched branch", payload({ headRefName: "other" })],
    ["nonpositive number", payload({ number: 0 })],
    ["wrong PR path", payload({ url: "https://github.com/timurproko/a1/pull/541" })],
    ["insecure URL", payload({ url: "http://github.com/timurproko/a1/pull/540" })],
    ["non-GitHub host", payload({ url: "https://example.com/timurproko/a1/pull/540" })],
    ["URL credentials", payload({ url: "https://user@github.com/timurproko/a1/pull/540" })],
    ["URL query", payload({ url: "https://github.com/timurproko/a1/pull/540?diff=split" })],
  ])("rejects %s from GitHub CLI", async (_label, stdout) => {
    await expect(fromCliPayload(stdout)).resolves.toBeNull();
  });

  it.each([
    "https://github.com/timurproko/a1.git",
    "ssh://git@github.com/timurproko/a1.git",
    "git@github.com:timurproko/a1.git",
  ])("queries the repository of supported GitHub remote %s", async remote => {
    const { fetcher, result } = fromRest(remote);
    await expect(result).resolves.toEqual({ number: 540, url: "https://github.com/timurproko/a1/pull/540" });
    expect(new URL(fetcher.mock.calls[0]![0]).pathname).toBe(`/repos/${REPOSITORY.owner}/${REPOSITORY.repository}/pulls`);
  });

  it.each([
    "",
    "https://user@github.com/timurproko/a1.git",
    "https://github.com:8443/timurproko/a1.git",
    "https://example.com/timurproko/a1.git",
    "ssh://other@github.com/timurproko/a1.git",
    "git@github.com:timurproko/a1/extra.git",
    "git@github.com:bad_owner/a1.git",
    "git@github.com:timurproko/../a1.git",
    "git@github.com:timurproko/a1.git\nhttps://github.com/other/repo",
  ])("rejects unsafe or ambiguous remote %s without a request", async remote => {
    const { fetcher, result } = fromRest(remote);
    await expect(result).resolves.toBeUndefined();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([
    ["open", restPull()],
    ["merged", restPull({ state: "closed", merged_at: "2026-09-25T10:00:00Z" })],
  ])("accepts one exact %s REST association", async (_state, pull) => {
    await expect(fromRest("git@github.com:timurproko/a1.git", [pull]).result).resolves.toEqual({
      number: 540,
      url: "https://github.com/timurproko/a1/pull/540",
    });
  });

  it.each([
    ["non-array", {}, undefined],
    ["empty response", [], null],
    ["closed-unmerged PR", [restPull({ state: "closed" })], null],
    ["invalid merge time", [restPull({ state: "closed", merged_at: "not-a-date" })], undefined],
    ["mismatched branch", [restPull({ head: { ref: "other", repo: { full_name: "timurproko/a1" } } })], null],
    ["mismatched head repository", [restPull({ head: { ref: BRANCH, repo: { full_name: "other/a1" } } })], null],
    ["mismatched base repository", [restPull({ base: { repo: { full_name: "other/a1" } } })], null],
    ["unsafe URL", [restPull({ html_url: "https://example.com/timurproko/a1/pull/540" })], undefined],
    ["wrong URL repository", [restPull({ html_url: "https://github.com/other/a1/pull/540" })], undefined],
    ["ambiguous response", [restPull(), restPull({ number: 541, html_url: "https://github.com/timurproko/a1/pull/541" })], undefined],
  ] as const)("rejects REST %s", async (_label, value, result) => {
    await expect(fromRest("git@github.com:timurproko/a1.git", value).result).resolves.toBe(result);
  });

  it("prefers a valid GitHub CLI result without calling REST", async () => {
    const executeGh = vi.fn(async () => payload());
    const restProbe = vi.fn(async () => ({ number: 541, url: "https://github.com/timurproko/a1/pull/541" }));
    await expect(readPullRequest("repo", BRANCH, new AbortController().signal, {}, {
      executeGh,
      restProbe,
    })).resolves.toEqual({ number: 540, url: "https://github.com/timurproko/a1/pull/540" });
    expect(restProbe).not.toHaveBeenCalled();
  });

  it("falls back to an unauthenticated exact-head REST request", async () => {
    const fetcher = vi.fn(async (_input: string | URL, _init?: RequestInit): Promise<Response> => response([restPull()]));
    await expect(readPullRequestFromGitHub("repo", BRANCH, new AbortController().signal, {}, {
      readOriginUrl: async () => "git@github.com:timurproko/a1.git",
      fetch: fetcher,
    })).resolves.toEqual({ number: 540, url: "https://github.com/timurproko/a1/pull/540" });

    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = fetcher.mock.calls[0]!;
    const endpoint = new URL(url);
    expect(endpoint.origin + endpoint.pathname).toBe("https://api.github.com/repos/timurproko/a1/pulls");
    expect(endpoint.searchParams.get("state")).toBe("all");
    expect(endpoint.searchParams.get("head")).toBe(`timurproko:${BRANCH}`);
    expect(init?.headers).not.toHaveProperty("authorization");
  });

  it.each(["GH_TOKEN", "GITHUB_TOKEN"])("uses optional %s only as an authorization header", async tokenName => {
    const fetcher = vi.fn(async (_input: string | URL, _init?: RequestInit): Promise<Response> => response([restPull()]));
    await readPullRequestFromGitHub("repo", BRANCH, new AbortController().signal, { [tokenName]: "secret-token" }, {
      readOriginUrl: async () => "https://github.com/timurproko/a1.git",
      fetch: fetcher,
    });
    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).not.toContain("secret-token");
    expect(init?.headers).toMatchObject({ authorization: "Bearer secret-token" });
  });

  it("falls back when GitHub CLI returns an ineligible payload", async () => {
    const restProbe = vi.fn(async () => ({ number: 540, url: "https://github.com/timurproko/a1/pull/540" }));
    await expect(readPullRequest("repo", BRANCH, new AbortController().signal, {}, {
      executeGh: async () => payload({ state: "CLOSED" }),
      restProbe,
    })).resolves.toEqual({ number: 540, url: "https://github.com/timurproko/a1/pull/540" });
    expect(restProbe).toHaveBeenCalledOnce();
  });

  it("aborts an active REST fallback with the lifecycle signal", async () => {
    const controller = new AbortController();
    const fetcher = vi.fn((_input: string | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
    }));
    const result = readPullRequestFromGitHub("repo", BRANCH, controller.signal, {}, {
      readOriginUrl: async () => "git@github.com:timurproko/a1.git",
      fetch: fetcher,
    });
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    controller.abort();
    await expect(result).resolves.toBeNull();
  });

  it("fails closed for malformed or oversized REST bodies", async () => {
    const malformed = new Response("{");
    const oversized = new Response(" ".repeat(1024 * 1024 + 1));
    for (const restResponse of [malformed, oversized]) {
      await expect(readPullRequestFromGitHub("repo", BRANCH, new AbortController().signal, {}, {
        readOriginUrl: async () => "git@github.com:timurproko/a1.git",
        fetch: async () => restResponse,
      })).resolves.toBeUndefined();
    }
  });

  it("fails closed for an invalid origin without issuing REST", async () => {
    const fetcher = vi.fn(async (_input: string | URL, _init?: RequestInit): Promise<Response> => response([restPull()]));
    await expect(readPullRequestFromGitHub("repo", BRANCH, new AbortController().signal, {}, {
      readOriginUrl: async () => "git@example.com:timurproko/a1.git",
      fetch: fetcher,
    })).resolves.toBeUndefined();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([403, 429, 500])("fails closed for REST status %i", async status => {
    await expect(readPullRequestFromGitHub("repo", BRANCH, new AbortController().signal, {}, {
      readOriginUrl: async () => "git@github.com:timurproko/a1.git",
      fetch: async () => response({ message: "unavailable" }, status),
    })).resolves.toBeUndefined();
  });

  it("does not use an empty fork-origin response as proof that an upstream PR disappeared", async () => {
    await expect(readPullRequestFromGitHub("repo", BRANCH, new AbortController().signal, {}, {
      confirmed: { number: 540, url: "https://github.com/timurproko/a1/pull/540" },
      readOriginUrl: async () => "git@github.com:contributor/a1.git", fetch: async () => response([]),
    })).resolves.toBeUndefined();
  });

  it("retains a confirmed PR on CLI plus REST failure only in the same context", async () => {
    vi.useFakeTimers();
    let revision = "first";
    const executeGh = vi.fn(async () => null as string | null).mockResolvedValueOnce(payload());
    const rest = vi.fn(async () => response({}, 503));
    const poller = new RepositoryMetadataPoller({
      repositoryContextReader: async () => ({ cwd: "fixture", branch: BRANCH, revision }),
      pullRequestRefreshMs: 0,
      pullRequestProbe: (cwd, branch, signal) => readPullRequest(cwd, branch, signal, {}, {
        executeGh, restProbe: (root, head, active) => readPullRequestFromGitHub(root, head, active, {}, {
          readOriginUrl: async () => "git@github.com:timurproko/a1.git", fetch: rest,
        }),
      }),
    }, { bindingGeneration: () => 1, sessionIdentity: () => ({ sessionId: "cache", sessionFile: "saved" }),
      fallbackCwd: () => "startup", disposed: () => false, changed: () => {} });
    const refresh = async () => { poller.refresh(); await vi.advanceTimersByTimeAsync(0); };
    try {
      poller.start(); await vi.advanceTimersByTimeAsync(0);
      expect(poller.pullRequest?.number).toBe(540);
      await refresh();
      expect(rest).toHaveBeenCalledOnce();
      expect(poller.pullRequest?.number).toBe(540);
      rest.mockResolvedValueOnce(response([]));
      await refresh();
      expect(poller.pullRequest).toBeNull();
      executeGh.mockResolvedValueOnce(payload());
      await refresh();
      expect(poller.pullRequest?.number).toBe(540);
      revision = "second";
      await refresh();
      expect(poller.revision).toBe("second");
      expect(poller.pullRequest).toBeNull();
    } finally { await poller.dispose(); vi.useRealTimers(); }
  });

  it("cancels discovery before invoking any collaborator", async () => {
    const controller = new AbortController();
    controller.abort();
    const executeGh = vi.fn(async () => payload());
    await expect(readPullRequest("repo", BRANCH, controller.signal, {}, { executeGh })).resolves.toBeNull();
    expect(executeGh).not.toHaveBeenCalled();
  });
});
