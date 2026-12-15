import { execFile } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { PRODUCT_IDENTITY } from "../../../../src/product-identity.js";
import { readPullRequest } from "../../../../src/integrations/pi/engine/repository-pr.js";
import { parsePullRequests, readPullRequestFromGitHub } from "../../../../src/integrations/pi/engine/repository-pr-rest.js";
import { resolvePullRequestTarget } from "../../../../src/integrations/pi/engine/repository-pr-target.js";

const branch = "fix/show-pr";
const repository = "owner/project";
const identity = { number: 540, url: `https://github.com/${repository}/pull/540` };
const target = { cwd: "unused", base: repository, head: repository, ref: branch };
const pull = (overrides = {}) => ({
  number: 540, html_url: identity.url, state: "open", merged_at: null,
  head: { ref: branch, repo: { full_name: repository } }, base: { repo: { full_name: repository } }, ...overrides,
});
const signal = () => new AbortController().signal;
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const exec = promisify(execFile);

async function fixture() {
  const scratch = resolve(".artifacts");
  await mkdir(scratch, { recursive: true });
  const root = await realpath(await mkdtemp(join(scratch, "pr-target-")));
  onTestFinished(() => rm(root, { recursive: true, force: true, maxRetries: 5 }));
  const cwd = join(root, "primary"), task = join(root, "slot");
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(root, "no-global-config") };
  const git = async (directory: string, ...args: string[]) => (await exec("git", args, { cwd: directory, env, windowsHide: true })).stdout;
  await git(root, "init", "-b", "main", cwd);
  await git(cwd, "-c", "user.name=Fixture", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-m", "fixture");
  await git(cwd, "worktree", "add", "-b", branch, task);
  return { cwd, task, git };
}

describe("stable PR discovery", () => {
  it("uses the verified repository instead of the task slot, primary branch, or process cwd", async () => {
    const { cwd, task, git } = await fixture();
    await git(task, "remote", "add", "origin", `https://github.com/${repository}.git`);
    const executeGh = vi.fn(async (selected: typeof target) => {
      const shim = `const {execFileSync} = require('node:child_process');
        console.log(JSON.stringify([process.cwd(), execFileSync(process.execPath, ['-p', 'process.cwd()'], {encoding: 'utf8'}).trim()]));`;
      const { stdout } = await exec(process.execPath, ["-e", shim], { cwd: selected.cwd, windowsHide: true });
      const dirs = JSON.parse(stdout) as string[];
      expect(await Promise.all(dirs.map(dir => realpath(dir)))).toEqual([cwd, cwd]);
      return JSON.stringify([pull()]);
    });
    const fetch = vi.fn();
    await expect(readPullRequest(task, branch, signal(), {
      primaryRoot: cwd, environment: {}, readGit: args => git(task, ...args), executeGh, fetch,
    })).resolves.toMatchObject({ pullRequest: identity });
    expect(executeGh).toHaveBeenCalledWith({ ...target, cwd }, expect.any(AbortSignal), expect.stringContaining("repos/owner/project/pulls?"));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("discovers a primary from a linked startup and resolves an explicit base and published fork ref", async () => {
    const { cwd, task, git } = await fixture();
    const configure = (key: string, value: string) => git(task, "config", key, value);
    await configure("remote.origin.url", "git@github-custom:contributor/project.git");
    await configure("url.git@github-custom:contributor/.insteadOf", "https://github.com/contributor/");
    await configure("remote.upstream.url", "https://github.com/unrelated/project");
    await configure("remote.review.url", `https://github.com/${repository}`);
    await configure("remote.review.gh-resolved", "base");
    await configure(`branch.${branch}.remote`, "origin");
    await configure(`branch.${branch}.merge`, "refs/heads/published");
    await configure(`branch.${branch}.pushremote`, "origin");
    const executeGh = vi.fn(async () => JSON.stringify([
      pull({ head: { ref: "published", repo: { full_name: "other/project" } } }),
      pull({ head: { ref: "published", repo: { full_name: "contributor/project" } } }),
    ]));
    await expect(readPullRequest(task, branch, signal(), { environment: {}, readGit: args => git(task, ...args), executeGh }))
      .resolves.toMatchObject({ pullRequest: identity });
    expect(executeGh).toHaveBeenCalledWith({ cwd, base: repository, head: "contributor/project", ref: "published" },
      expect.any(AbortSignal), expect.stringContaining("head=contributor%3Apublished"));
  });

  it("ignores a non-GitHub upstream when origin is the GitHub repository", async () => {
    const { cwd, task, git } = await fixture();
    await git(task, "remote", "add", "upstream", "https://example.com/another/project");
    await git(task, "remote", "add", "origin", `https://github.com/${repository}`);
    const executeGh = vi.fn(async () => JSON.stringify([pull()]));
    await expect(readPullRequest(task, branch, signal(), {
      primaryRoot: cwd, environment: {}, readGit: args => git(task, ...args), executeGh,
    })).resolves.toMatchObject({ pullRequest: identity });
    expect(executeGh).toHaveBeenCalledWith({ ...target, cwd }, expect.any(AbortSignal), expect.any(String));
  });

  it("uses the tracking repository as base when pushing to a separate fork", async () => {
    const { cwd, task, git } = await fixture();
    await git(task, "remote", "add", "origin", "https://github.com/contributor/project");
    await git(task, "remote", "add", "parent", `https://github.com/${repository}`);
    await git(task, "config", `branch.${branch}.remote`, "parent");
    await git(task, "config", `branch.${branch}.merge`, "refs/heads/main");
    await git(task, "config", `branch.${branch}.pushRemote`, "origin");
    const executeGh = vi.fn(async () => JSON.stringify([pull({ head: { ref: branch, repo: { full_name: "contributor/project" } } })]));
    await expect(readPullRequest(task, branch, signal(), {
      primaryRoot: cwd, environment: {}, readGit: args => git(task, ...args), executeGh,
    })).resolves.toMatchObject({ pullRequest: identity });
    expect(executeGh).toHaveBeenCalledWith({ ...target, cwd, head: "contributor/project" }, expect.any(AbortSignal), expect.any(String));
  });

  it("uses the same-name head for matching pushes, not the tracking branch's PR", async () => {
    const { cwd, task, git } = await fixture();
    await git(task, "remote", "add", "origin", `https://github.com/${repository}`);
    await git(task, "config", `branch.${branch}.remote`, "origin");
    await git(task, "config", `branch.${branch}.merge`, "refs/heads/published");
    await git(task, "config", "push.default", "matching");
    const executeGh = vi.fn(async () => JSON.stringify([pull({ number: 99, html_url: `https://github.com/${repository}/pull/99`,
      head: { ref: "published", repo: { full_name: repository } } }), pull()]));
    await expect(readPullRequest(task, branch, signal(), {
      primaryRoot: cwd, environment: {}, readGit: args => git(task, ...args), executeGh,
    })).resolves.toMatchObject({ pullRequest: identity });
    expect(executeGh).toHaveBeenCalledWith({ ...target, cwd }, expect.any(AbortSignal), expect.any(String));
  });

  it("does not run gh in a task when given an unsafe primary", async () => {
    const { task } = await fixture();
    const executeGh = vi.fn();
    await expect(readPullRequest(task, branch, signal(), { primaryRoot: task, executeGh })).resolves.toEqual({});
    expect(executeGh).not.toHaveBeenCalled();
  });

  it.each(["OPEN", "MERGED", "CLOSED", "WRONG_BRANCH"])("keeps the validated preview for %s", async state => {
    const executeGh = vi.fn();
    const preview = JSON.stringify({ ...identity, state, headRefName: state === "WRONG_BRANCH" ? "other" : branch });
    await expect(readPullRequest("ignored", branch, signal(), {
      executeGh, environment: { [PRODUCT_IDENTITY.environment.prFooterPreview]: preview },
    })).resolves.toEqual({ pullRequest: state === "OPEN" || state === "MERGED" ? identity : null });
    expect(executeGh).not.toHaveBeenCalled();
  });

  it("falls back from CLI to the same REST head filter and preserves the resolved target on failure", async () => {
    const { cwd, task, git } = await fixture();
    await git(task, "remote", "add", "origin", `ssh://git@github.com/${repository}.git`);
    const options = { primaryRoot: cwd, environment: {}, readGit: (args: string[]) => git(task, ...args), executeGh: async () => "{" };
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(response([pull()])).mockResolvedValueOnce(response({}, 403));
    await expect(readPullRequest(task, branch, signal(), { ...options, fetch })).resolves.toMatchObject({ pullRequest: identity });
    await expect(readPullRequest(task, branch, signal(), { ...options, fetch })).resolves.toEqual({ target: `${repository} ${repository}:${branch}` });
    const url = new URL(String(fetch.mock.calls[0]![0]));
    expect(url.origin + url.pathname).toBe(`https://api.github.com/repos/${repository}/pulls`);
    expect(url.searchParams.get("head")).toBe(`owner:${branch}`);
    expect(url.searchParams.get("state")).toBe("all");
  });
});

describe("exact PR responses", () => {
  it("rejects unsafe or ambiguous GitHub remote identities", async () => {
    const { cwd, task } = await fixture();
    for (const url of ["https://user@github.com/owner/project", "https://github.com:8443/owner/project", "git@example.com:owner/project",
      "ssh://other@github.com/owner/project", "git@github.com:bad_owner/project", "https://github.com/owner/../project",
      "git@github.com:owner/project\nhttps://github.com/other/project"]) {
      await expect(resolvePullRequestTarget(task, branch, cwd, async args => args[0] === "config" ? `remote.origin.url\n${url}\0` : `${url}\n`))
        .resolves.toBeUndefined();
    }
  });
  it("distinguishes no match, verified merged, and inconclusive results", () => {
    const parse = (value: unknown) => parsePullRequests(JSON.stringify(value), target);
    expect(parse([])).toBeNull();
    expect(parse([pull({ state: "closed" })])).toBeNull();
    expect(parse([pull({ state: "closed", merged_at: "2026-09-25T10:00:00Z" })])).toEqual(identity);
    expect(parse([pull({ head: { ref: "other", repo: { full_name: repository } } })])).toBeNull();
    expect(parse([pull({ head: { ref: branch, repo: { full_name: "other/project" } } })])).toBeNull();
    expect(parse([pull({ base: { repo: { full_name: "other/project" } } })])).toBeNull();
    expect(parse([pull({ html_url: "https://example.com/owner/project/pull/540" })])).toBeUndefined();
    expect(parse([pull({ number: 0 })])).toBeUndefined();
    expect(parse([pull(), pull()])).toBeUndefined();
    expect(parse(Array.from({ length: 100 }, () => pull()))).toBeUndefined();
  });
  it.each(["GH_TOKEN", "GITHUB_TOKEN"])("uses %s only in the REST authorization header", async name => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(response([pull()]));
    await expect(readPullRequestFromGitHub(target, signal(), { [name]: "token" }, fetch)).resolves.toEqual(identity);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).not.toContain("token");
    expect(init?.headers).toMatchObject({ authorization: "Bearer token" });
  });
  it("aborts an active REST request and rejects oversized or malformed responses", async () => {
    const controller = new AbortController();
    const fetch = vi.fn<typeof globalThis.fetch>((_url, init) => new Promise((_res, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
    }));
    const result = readPullRequestFromGitHub(target, controller.signal, {}, fetch);
    controller.abort();
    await expect(result).resolves.toBeUndefined();
    for (const bad of [new Response("{"), new Response(" ".repeat(1024 * 1024 + 1))]) {
      await expect(readPullRequestFromGitHub(target, signal(), {}, async () => bad)).resolves.toBeUndefined();
    }
  });
});
