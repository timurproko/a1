import { PRODUCT_IDENTITY } from "../../../product-identity.js";

export interface PiPullRequestIdentity {
  readonly number: number;
  readonly url: string;
}

export type PiPullRequestProbe = (
  cwd: string,
  branch: string,
  signal: AbortSignal,
) => Promise<PiPullRequestIdentity | null | undefined>;

type PiCommandReader = (cwd: string, signal: AbortSignal) => Promise<string | null>;
type PiPullRequestRestProbe = (
  cwd: string,
  branch: string,
  signal: AbortSignal,
  environment: NodeJS.ProcessEnv,
) => Promise<PiPullRequestIdentity | null | undefined>;

interface PiPullRequestDiscoveryDependencies {
  readonly executeGh?: PiCommandReader;
  readonly restProbe?: PiPullRequestRestProbe;
  readonly confirmed?: PiPullRequestIdentity | undefined;
}

const GH_TIMEOUT_MS = 5_000;
const GH_MAX_BUFFER_BYTES = 64 * 1024;

/** Read an exact branch's open or merged PR, preferring GitHub CLI before the REST fallback. */
export async function readPullRequest(
  cwd: string,
  branch: string,
  signal: AbortSignal,
  environment: NodeJS.ProcessEnv = process.env,
  dependencies: PiPullRequestDiscoveryDependencies = {},
): Promise<PiPullRequestIdentity | null | undefined> {
  if (branch.length === 0 || signal.aborted) return null;
  const preview = environment[PRODUCT_IDENTITY.environment.prFooterPreview];
  if (preview !== undefined) return parsePullRequest(preview, branch);

  const stdout = await (dependencies.executeGh ?? executeGh)(cwd, signal);
  if (stdout !== null) {
    const pullRequest = parsePullRequest(stdout, branch);
    if (pullRequest !== null) return pullRequest;
  }
  if (signal.aborted) return null;
  try {
    return await (dependencies.restProbe === undefined
      ? readPullRequestFromRest(cwd, branch, signal, environment, dependencies.confirmed)
      : dependencies.restProbe(cwd, branch, signal, environment));
  }
  catch { return undefined; }
}

/** Parse and validate the normalized payload emitted by `gh pr view`. */
function parsePullRequest(stdout: string, branch: string): PiPullRequestIdentity | null {
  let value: unknown;
  try {
    value = JSON.parse(stdout);
  } catch {
    return null;
  }
  if (!isRecord(value)
    || !Number.isSafeInteger(value.number)
    || (value.number as number) <= 0
    || (value.state !== "OPEN" && value.state !== "MERGED")
    || value.headRefName !== branch
    || typeof value.url !== "string") return null;

  const number = value.number as number;
  try {
    const url = new URL(value.url);
    if (url.protocol !== "https:"
      || url.hostname.toLowerCase() !== "github.com"
      || url.username !== ""
      || url.password !== ""
      || url.port !== ""
      || url.search !== ""
      || url.hash !== ""
      || !new RegExp(`^/[^/]+/[^/]+/pull/${number}/?$`, "u").test(url.pathname)) return null;
    return { number, url: url.href.replace(/\/$/u, "") };
  } catch {
    return null;
  }
}

async function readPullRequestFromRest(
  cwd: string,
  branch: string,
  signal: AbortSignal,
  environment: NodeJS.ProcessEnv,
  confirmed: PiPullRequestIdentity | undefined,
): Promise<PiPullRequestIdentity | null | undefined> {
  try {
    const fallback = await import("./repository-pr-rest.js");
    if (signal.aborted) return null;
    return await fallback.readPullRequestFromGitHub(cwd, branch, signal, environment, { confirmed });
  } catch {
    return undefined;
  }
}

async function executeGh(cwd: string, signal: AbortSignal): Promise<string | null> {
  try {
    const { readMetadataCommand } = await import("../../../foundation/lifecycle/index.js");
    return await readMetadataCommand("gh", ["pr", "view", "--json", "number,url,state,headRefName"],
      { cwd, timeout: GH_TIMEOUT_MS, maxBuffer: GH_MAX_BUFFER_BYTES, signal });
  } catch { return null; }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
