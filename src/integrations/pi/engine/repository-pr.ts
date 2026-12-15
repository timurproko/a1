import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { PRODUCT_IDENTITY } from "../../../product-identity.js";
import type { PiPullRequestIdentity, PullRequestTarget } from "./repository-pr-target.js";
export type { PiPullRequestIdentity } from "./repository-pr-target.js";

export type PiPullRequestProbe = (
  cwd: string, branch: string, signal: AbortSignal,
) => Promise<PiPullRequestIdentity | null | undefined>;

/** The resolved remote target and the result, when discovery was conclusive. */
export interface PullRequestRead {
  readonly target?: string;
  /** Undefined is inconclusive; null is a verified absence. */
  readonly pullRequest?: PiPullRequestIdentity | null | undefined;
}

interface PullRequestDiscoveryOptions {
  readonly primaryRoot?: string | undefined;
  readonly sessionId?: unknown;
  readonly environment?: NodeJS.ProcessEnv;
  readonly readGit?: (args: string[]) => Promise<string>;
  readonly executeGh?: (target: PullRequestTarget, signal: AbortSignal, endpoint: string) => Promise<string | null>;
  readonly fetch?: typeof fetch;
}

const execute = promisify(execFile);

/** Query the explicit PR target from its stable primary checkout, with REST as fallback. */
export async function readPullRequest(
  cwd: string, branch: string, signal: AbortSignal, options: PullRequestDiscoveryOptions = {},
): Promise<PullRequestRead> {
  if (branch.length === 0 || signal.aborted) return {};
  const environment = options.environment ?? process.env;
  const preview = environment[PRODUCT_IDENTITY.environment.prFooterPreview];
  if (preview !== undefined) return { pullRequest: parsePreview(preview, branch) };
  const [{ resolvePullRequestTarget }, { worktreeGitEnvironment, withCheckoutMetadata, readMetadataGit }] = await Promise.all([
    import("./repository-pr-target.js"), import("../../../foundation/lifecycle/index.js"),
  ]);
  if (signal.aborted) return {};
  const env = worktreeGitEnvironment(environment);
  const git = options.readGit ?? ((args: string[]) => readMetadataGit(args, cwd, 64 * 1024, signal));
  const target = await withCheckoutMetadata(options.sessionId, "pull-request target", () =>
    resolvePullRequestTarget(cwd, branch, options.primaryRoot, git, environment.GH_REPO)).catch(() => undefined);
  if (target === undefined || signal.aborted) return {};
  const key = `${target.base.toLowerCase()} ${target.head.toLowerCase()}:${target.ref}`;
  const { parsePullRequests, pullRequestEndpoint, readPullRequestFromGitHub } = await import("./repository-pr-rest.js");
  if (signal.aborted) return {};
  const launch = options.executeGh ?? ((selected, lifecycle, endpoint) => executeGh(selected, lifecycle, endpoint, env));
  const stdout = await launch(target, signal, pullRequestEndpoint(target)).catch(() => null);
  if (signal.aborted) return {};
  const result = stdout === null ? undefined : parsePullRequests(stdout, target);
  const pullRequest = result === undefined ? await readPullRequestFromGitHub(target, signal, environment, options.fetch) : result;
  return pullRequest === undefined ? { target: key } : { target: key, pullRequest };
}

async function executeGh(target: PullRequestTarget, signal: AbortSignal, endpoint: string, env: NodeJS.ProcessEnv): Promise<string> {
  const { stdout } = await execute("gh", ["api", "--hostname", "github.com", endpoint], {
    cwd: target.cwd, env, windowsHide: true, timeout: 5_000, maxBuffer: 1024 * 1024, signal, encoding: "utf8",
  });
  return stdout;
}

function parsePreview(stdout: string, branch: string): PiPullRequestIdentity | null {
  let value: unknown;
  try { value = JSON.parse(stdout); } catch { return null; }
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const { number, url: rawUrl, state, headRefName } = value as Record<string, unknown>;
  if (typeof number !== "number" || !Number.isSafeInteger(number) || number < 1
    || (state !== "OPEN" && state !== "MERGED") || headRefName !== branch || typeof rawUrl !== "string") return null;
  const url = rawUrl.replace(/\/$/u, "");
  const match = new RegExp(`^https://github\\.com/[a-z0-9][a-z0-9-]{0,38}/([a-z0-9_.-]+)/pull/${number}$`, "iu").exec(url);
  return match !== null && match[1] !== "." && match[1] !== ".." ? { number, url } : null;
}
