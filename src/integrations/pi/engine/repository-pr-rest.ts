import type { PiPullRequestIdentity, PullRequestTarget } from "./repository-pr-target.js";

const PROBE_TIMEOUT_MS = 5_000;
const RESPONSE_MAX_BUFFER_BYTES = 1024 * 1024;
const PAGE_SIZE = 100;

/** CLI and REST use the same explicit GitHub endpoint and exact head filter. */
export function pullRequestEndpoint(target: PullRequestTarget): string {
  const query = new URLSearchParams({ state: "all", head: `${target.head.split("/")[0]}:${target.ref}`, per_page: String(PAGE_SIZE) });
  return `repos/${target.base}/pulls?${query}`;
}

/** Return undefined when discovery was inconclusive; null means a verified absence. */
export async function readPullRequestFromGitHub(
  target: PullRequestTarget, signal: AbortSignal, environment: NodeJS.ProcessEnv, request: typeof fetch = fetch,
): Promise<PiPullRequestIdentity | null | undefined> {
  const headers: Record<string, string> = {
    accept: "application/vnd.github+json", "user-agent": "a1-pr-footer", "x-github-api-version": "2022-11-28",
  };
  const token = environment.GH_TOKEN || environment.GITHUB_TOKEN;
  if (token?.trim()) headers.authorization = `Bearer ${token}`;
  try {
    if (signal.aborted) return;
    const response = await request(`https://api.github.com/${pullRequestEndpoint(target)}`, {
      headers, signal: AbortSignal.any([signal, AbortSignal.timeout(PROBE_TIMEOUT_MS)]), redirect: "error",
    });
    const length = response.headers.get("content-length");
    if (!response.ok || response.redirected || (length !== null && (!/^\d+$/u.test(length) || Number(length) > RESPONSE_MAX_BUFFER_BYTES))) return;
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength <= RESPONSE_MAX_BUFFER_BYTES && !signal.aborted) return parsePullRequests(new TextDecoder().decode(bytes), target);
  } catch { return; }
}

/** Only an unambiguous exact base/head match in a complete response can replace a known PR. */
export function parsePullRequests(stdout: string, target: PullRequestTarget): PiPullRequestIdentity | null | undefined {
  let value: unknown;
  try { value = JSON.parse(stdout); } catch { return; }
  if (!Array.isArray(value) || value.length >= PAGE_SIZE) return;
  let found: PiPullRequestIdentity | null = null;
  for (const row of value) {
    if (!isRecord(row) || !isRecord(row.head) || !isRecord(row.base)
      || !isRecord(row.base.repo) || typeof row.base.repo.full_name !== "string"
      || typeof row.head.ref !== "string" || (row.state !== "open" && row.state !== "closed")) return;
    if (row.head.ref !== target.ref || row.base.repo.full_name.toLowerCase() !== target.base.toLowerCase()) continue;
    if (row.state === "closed" && row.merged_at === null) continue;
    if (row.state === "closed" && (typeof row.merged_at !== "string" || !Number.isFinite(Date.parse(row.merged_at)))) return;
    // Protocol: GitHub can omit a deleted fork; the head label alone does not establish its identity.
    if (!isRecord(row.head.repo) || typeof row.head.repo.full_name !== "string") return;
    if (row.head.repo.full_name.toLowerCase() !== target.head.toLowerCase()) continue;
    if (found !== null || !Number.isSafeInteger(row.number) || (row.number as number) < 1 || typeof row.html_url !== "string") return;
    const path = `/${target.base}/pull/${row.number}`.toLowerCase();
    const url = row.html_url.replace(/\/$/u, "");
    if (url.toLowerCase() !== `https://github.com${path}`) return;
    found = { number: row.number as number, url };
  }
  return found;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
