import { realpath } from "node:fs/promises";
import { isAbsolute, relative, sep } from "node:path";

export interface PiPullRequestIdentity {
  readonly number: number;
  readonly url: string;
}

export interface PullRequestTarget {
  readonly cwd: string;
  readonly base: string;
  readonly head: string;
  readonly ref: string;
}

type GitReader = (args: string[]) => Promise<string>;

/** Resolve remote identities using the selected worktree, never the primary's active branch. */
export async function resolvePullRequestTarget(
  cwd: string, branch: string, primaryRoot: string | undefined, git: GitReader, repoOverride?: string,
): Promise<PullRequestTarget | undefined> {
  const { primary, top } = await readCheckoutPaths(cwd, primaryRoot, git);
  const inside = relative(top, primary);
  if ((inside === "" && primaryRoot !== undefined)
    || (inside !== "" && !isAbsolute(inside) && inside !== ".." && !inside.startsWith(`..${sep}`))) return;

  const branchKey = `branch.${branch}.`;
  const escaped = branchKey.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const config = await git(["config", "--null", "--get-regexp",
    `^(remote\\..*\\.(url|pushurl|gh-resolved|push)|remote\\.pushdefault|${escaped}(remote|pushremote|merge)|push\\.default|url\\..*\\.(insteadof|pushinsteadof))$`]);
  const values = readConfig(config);
  const remotes = [...values.keys()].flatMap(key => key.startsWith("remote.") && key.endsWith(".url") ? [key.slice(7, -4)] : []);
  const tracked = last(values, `${branchKey}remote`);
  const pushRemote = last(values, `${branchKey}pushremote`) ?? last(values, "remote.pushdefault") ?? tracked
    ?? await defaultPushRemote(values, remotes, git);
  if (pushRemote === undefined) return;
  const base = repoOverride !== undefined ? explicitRepo(repoOverride) : await selectBase(values, remotes, tracked, pushRemote, git);
  if (base === undefined) return;
  const head = await remoteRepo(values, pushRemote, true, git);
  const ref = await publishedRef(values, branch, pushRemote, tracked, git);
  if (head !== undefined && ref !== undefined) return { cwd: primary, base, head, ref };
}

async function readCheckoutPaths(cwd: string, primaryRoot: string | undefined, git: GitReader) {
  if (primaryRoot !== undefined) return { top: await realpath(cwd), primary: await realpath(primaryRoot) };
  const row = (await git(["worktree", "list", "--porcelain", "-z"])).split("\0", 1)[0];
  const main = row?.startsWith("worktree ") ? row.slice(9) : "";
  if (!isAbsolute(main)) throw new Error("primary checkout unavailable");
  const top = (await git(["rev-parse", "--show-toplevel"])).trimEnd();
  if (!isAbsolute(top)) throw new Error("checkout root unavailable");
  return { top: await realpath(top), primary: await realpath(main) };
}

type GitConfig = ReadonlyMap<string, readonly string[]>;

function readConfig(stdout: string): GitConfig {
  const values = new Map<string, string[]>();
  for (const entry of stdout.split("\0")) {
    const newline = entry.indexOf("\n");
    if (newline === -1) continue;
    const key = entry.slice(0, newline);
    const entries = values.get(key) ?? [];
    entries.push(entry.slice(newline + 1));
    values.set(key, entries);
  }
  return values;
}

function last(config: GitConfig, key: string): string | undefined { return config.get(key)?.at(-1); }

async function defaultPushRemote(config: GitConfig, remotes: string[], git: GitReader) {
  if (remotes.includes("origin") && await remoteRepo(config, "origin", true, git) !== undefined) return "origin";
  let candidate: string | undefined;
  for (const name of remotes) {
    if (name === "origin" || await remoteRepo(config, name, true, git) === undefined) continue;
    if (candidate !== undefined) return;
    candidate = name;
  }
  return candidate;
}

async function selectBase(config: GitConfig, remotes: string[], tracked: string | undefined, push: string, git: GitReader) {
  const explicit = remotes.filter(name => config.has(`remote.${name}.gh-resolved`));
  if (explicit.length > 0) {
    if (explicit.length !== 1) return;
    const name = explicit[0]!;
    const resolved = last(config, `remote.${name}.gh-resolved`);
    return resolved === "base" ? await remoteRepo(config, name, false, git) : explicitRepo(resolved ?? "");
  }
  // Invariant: a distinct tracking remote identifies the upstream in a triangular push setup.
  const candidates = new Set([tracked !== push ? tracked : undefined, "upstream", "github", "origin", tracked]);
  for (const name of candidates) {
    if (name === undefined || !remotes.includes(name)) continue;
    const repo = await remoteRepo(config, name, false, git);
    if (repo !== undefined) return repo;
  }
  let candidate: string | undefined;
  for (const name of remotes) {
    if (candidates.has(name)) continue;
    const repo = await remoteRepo(config, name, false, git);
    if (repo === undefined) continue;
    if (candidate !== undefined && candidate.toLowerCase() !== repo.toLowerCase()) return;
    candidate = repo;
  }
  return candidate;
}

async function remoteRepo(config: GitConfig, name: string, push: boolean, git: GitReader): Promise<string | undefined> {
  const urls = (await git(["remote", "get-url", "--all", ...(push ? ["--push"] : []), "--", name])).trimEnd().split(/\r?\n/u);
  if (urls.length !== 1) return;
  const url = urls[0]!;
  const direct = parseGitHubRepositoryRemote(url);
  if (direct !== undefined) return direct;
  // Compatibility: a canonical GitHub rewrite can identify a local SSH account alias.
  const matches = new Set<string>();
  for (const [key, prefixes] of config) {
    const rewrite = /^url\.(.+)\.(?:insteadof|pushinsteadof)$/u.exec(key);
    if (rewrite === null || !url.startsWith(rewrite[1]!)) continue;
    for (const prefix of prefixes) {
      const repo = parseGitHubRepositoryRemote(prefix + url.slice(rewrite[1]!.length));
      if (repo !== undefined) matches.add(repo.toLowerCase());
    }
  }
  return matches.size === 1 ? [...matches][0] : undefined;
}

async function publishedRef(config: GitConfig, branch: string, remote: string, tracked: string | undefined, git: GitReader) {
  const tracking = config.get(`branch.${branch}.merge`);
  if (tracked === remote && tracking !== undefined && tracking.length !== 1) return;
  const branchRef = `refs/heads/${branch}`;
  const pushed = config.has(`remote.${remote}.push`)
    ? (await git(["for-each-ref", "--format=%(refname)%09%(push:remotename)%09%(push:remoteref)", branchRef]))
      .split(/\r?\n/u).map(row => row.split("\t")).find(([ref, name]) => ref === branchRef && name === remote)?.[2]
    : undefined;
  if (config.has(`remote.${remote}.push`) && !pushed) return;
  const sameName = ["current", "matching"].includes(last(config, "push.default") ?? "");
  const ref = pushed || (tracked === remote && !sameName ? tracking?.[0] : undefined) || branchRef;
  return ref.startsWith("refs/heads/") && ref.length > 11 ? ref.slice(11) : undefined;
}

/** Parse public GitHub identities without accepting credentials or arbitrary hosts. */
function parseGitHubRepositoryRemote(remote: string): string | undefined {
  if (/[\r\n]/u.test(remote)) return;
  const scp = /^git@github\.com:([^/]+)\/([^/]+)$/iu.exec(remote);
  if (scp !== null) return explicitRepo(`${scp[1]}/${scp[2]}`);
  try {
    const url = new URL(remote);
    if (url.hostname.toLowerCase() !== "github.com" || url.password || url.port || url.search || url.hash
      || !(url.protocol === "https:" && !url.username || url.protocol === "ssh:" && url.username === "git")) return;
    const rawPath = /^(?:https|ssh):\/\/[^/]+\/([^/]+\/[^/]+)$/iu.exec(remote)?.[1];
    return rawPath === undefined ? undefined : explicitRepo(rawPath);
  } catch { return; }
}

function explicitRepo(value: string): string | undefined {
  const repo = value.replace(/^github\.com\//iu, "").replace(/\.git$/iu, "");
  const match = /^[a-z0-9][a-z0-9-]{0,38}\/([a-z0-9_.-]+)$/iu.exec(repo);
  if (match !== null && match[1] !== "." && match[1] !== "..") return repo;
}
