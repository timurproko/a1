import { existsSync } from "node:fs";
import type { PiPullRequestIdentity, PiPullRequestProbe, PullRequestRead } from "./repository-pr.js";

const PULL_REQUEST_REFRESH_MS = 60_000;
const REPOSITORY_CONTEXT_POLL_MS = 5_000;
const GIT_BRANCH_MAX_BUFFER_BYTES = 4 * 1024;

interface PiRepositoryContextSelection {
  readonly cwd: string;
  readonly branch: string;
  readonly revision?: string;
  readonly primaryRoot?: string;
}
export type PiRepositoryContextReader = (sessionId: string, sessionFile: string, signal: AbortSignal) => Promise<PiRepositoryContextSelection | null>;
type PiGitBranchReader = (cwd: string, signal: AbortSignal) => Promise<string | null>;

export interface RepositoryMetadataOptions {
  readonly pullRequestProbe?: PiPullRequestProbe;
  readonly pullRequestRefreshMs?: number;
  readonly repositoryContextPollMs?: number;
  readonly repositoryContextReader?: PiRepositoryContextReader;
  readonly gitBranchReader?: PiGitBranchReader;
}

export interface RepositoryMetadataPorts {
  /** The session binding generation; a probe started under an older one is dropped. */
  bindingGeneration(): number;
  /** The bound session's id and file, when its session manager exposes them. */
  sessionIdentity(): { readonly sessionId: unknown; readonly sessionFile: unknown };
  /** The engine cwd, used when no associated repository context is known. */
  fallbackCwd(): string;
  disposed(): boolean;
  /** The branch, pull request or repository path changed. */
  changed(): void;
}

/**
 * The branch and pull request shown for the bound session: a poll loop with one probe in flight,
 * a pending flag for a refresh requested meanwhile, a slower pull-request clock, and a guard that
 * drops results from an aborted probe, an older binding or a disposed engine.
 */
export class RepositoryMetadataPoller {
  readonly #ports: RepositoryMetadataPorts;
  readonly #pullRequestProbe: PiPullRequestProbe | undefined;
  readonly #pullRequestRefreshMs: number;
  readonly #pollMs: number;
  readonly #contextReader: PiRepositoryContextReader;
  readonly #branchReader: PiGitBranchReader;
  #cwd: string;
  #selection: { branch: string | null; revision: string | null; prTarget?: string } = { branch: null, revision: null };
  #pullRequest: PiPullRequestIdentity | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #abort: AbortController | undefined;
  #task: Promise<void> | undefined;
  #pending = false;
  #lastPullRequestProbeAt: number | null = null;
  #mode: "stopped" | "polling" | "paused" = "stopped";

  constructor(options: RepositoryMetadataOptions, ports: RepositoryMetadataPorts) {
    this.#ports = ports;
    this.#cwd = ports.fallbackCwd();
    this.#pullRequestProbe = options.pullRequestProbe;
    this.#pullRequestRefreshMs = options.pullRequestRefreshMs ?? PULL_REQUEST_REFRESH_MS;
    this.#pollMs = options.repositoryContextPollMs ?? REPOSITORY_CONTEXT_POLL_MS;
    this.#contextReader = options.repositoryContextReader ?? (async () => null);
    this.#branchReader = options.gitBranchReader ?? readGitBranch;
  }

  get cwd(): string {
    return this.#cwd;
  }

  get branch(): string | null {
    return this.#selection.branch;
  }

  get revision(): string | null { return this.#selection.revision; }

  get pullRequest(): PiPullRequestIdentity | null {
    return this.#pullRequest;
  }

  /** Enable polling and probe now. */
  start(): void {
    this.#mode = "polling";
    this.refresh();
  }

  /** Probe now while polling is enabled; a request made during a probe runs once it settles. */
  refresh(): void {
    if (this.#mode !== "polling" || this.#ports.disposed()) return;
    if (this.#task !== undefined) {
      this.#pending = true;
      return;
    }
    if (this.#timer !== undefined) clearTimeout(this.#timer);
    this.#timer = undefined;
    const task = this.#probe();
    this.#task = task;
    const settled = (): void => {
      if (this.#task === task) this.#task = undefined;
      if (!this.#pending) return;
      this.#pending = false;
      this.refresh();
    };
    void task.then(settled, settled);
  }

  /** Abort the running probe and forget the previous binding's metadata. */
  reset(): void {
    if (this.#mode === "paused") return;
    this.#interrupt();
    this.#cwd = this.#ports.fallbackCwd();
    this.#selection = { branch: null, revision: null };
    this.#pullRequest = null;
    this.#lastPullRequestProbeAt = null;
  }

  pauseForWorktreeTransition(): void {
    if (this.#mode !== "polling") return;
    this.#mode = "paused";
    this.#interrupt();
  }

  resumeAfterWorktreeTransition(committed: boolean): void {
    if (this.#mode !== "paused") return;
    this.#mode = "polling";
    if (committed) this.reset();
    this.refresh();
  }

  /** Stop polling; resolves once the running probe has settled. */
  async dispose(): Promise<void> {
    this.#mode = "stopped";
    this.#interrupt();
    await this.#task;
  }

  #interrupt(): void {
    if (this.#timer !== undefined) clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#pending = false;
    this.#abort?.abort();
  }

  #current(controller: AbortController, generation: number): boolean {
    return !controller.signal.aborted && generation === this.#ports.bindingGeneration() && this.#mode === "polling" && !this.#ports.disposed();
  }

  async #probe(): Promise<void> {
    if (this.#abort !== undefined || this.#ports.disposed()) return;
    const controller = new AbortController();
    const generation = this.#ports.bindingGeneration();
    this.#abort = controller;
    const { sessionId, sessionFile } = this.#ports.sessionIdentity();
    try {
      const { withCheckoutMetadata } = await import("../../../foundation/lifecycle/index.js");
      if (!this.#current(controller, generation)) return;
      const { nextCwd, nextBranch, nextRevision, primaryRoot } = await withCheckoutMetadata(sessionId, "repository context", async () => {
        const selected = typeof sessionId === "string" && sessionId && typeof sessionFile === "string" && sessionFile
          ? await this.#contextReader(sessionId, sessionFile, controller.signal) : null;
        controller.signal.throwIfAborted();
        const nextCwd = selected?.cwd ?? this.#ports.fallbackCwd();
        return { nextCwd, nextRevision: selected?.revision ?? null, primaryRoot: selected?.primaryRoot,
          nextBranch: selected === null ? await this.#branchReader(nextCwd, controller.signal) : selected.branch };
      });
      if (!this.#current(controller, generation)) return;
      const metadataChanged = nextCwd !== this.#cwd || nextBranch !== this.#selection.branch || nextRevision !== this.#selection.revision;
      const remoteDue = metadataChanged || this.#lastPullRequestProbeAt === null
        || Date.now() - this.#lastPullRequestProbeAt >= this.#pullRequestRefreshMs;
      if (remoteDue) {
        const result = await this.#lookup(nextCwd, nextBranch, primaryRoot, sessionId, controller.signal);
        if (!this.#current(controller, generation)) return;
        const sameContext = nextCwd === this.#cwd && nextBranch === this.#selection.branch && nextRevision === this.#selection.revision;
        const target = result.target ?? (sameContext ? this.#selection.prTarget : undefined);
        const prior = sameContext && target === this.#selection.prTarget ? this.#pullRequest : null;
        this.#apply(nextCwd, nextBranch, result.pullRequest === undefined ? prior : result.pullRequest, nextRevision, target);
      }
    } catch {
      // Invariant: unverifiable context is not evidence of an exit; retain the last verified selection.
    } finally {
      if (this.#abort === controller) this.#abort = undefined;
    }
    if (!this.#current(controller, generation)) return;
    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      this.refresh();
    }, this.#pollMs);
    this.#timer.unref?.();
  }

  async #lookup(cwd: string, branch: string | null, primaryRoot: string | undefined, sessionId: unknown, signal: AbortSignal): Promise<PullRequestRead> {
    try {
      if (branch === null) return { pullRequest: null };
      const probe = this.#pullRequestProbe;
      if (probe !== undefined) {
        const { withCheckoutMetadata } = await import("../../../foundation/lifecycle/index.js");
        signal.throwIfAborted();
        return { pullRequest: await withCheckoutMetadata(sessionId, "pull-request", () => probe(cwd, branch, signal)) };
      }
      const { readPullRequest } = await import("./repository-pr.js");
      return await readPullRequest(cwd, branch, signal, { primaryRoot, sessionId });
    } catch { return {}; }
  }

  #apply(cwd: string, branch: string | null, pullRequest: PiPullRequestIdentity | null, revision: string | null, prTarget: string | undefined): void {
    const changed = cwd !== this.#cwd || branch !== this.#selection.branch || revision !== this.#selection.revision || !samePullRequest(this.#pullRequest, pullRequest);
    this.#cwd = cwd;
    this.#selection = { branch, revision, ...(prTarget === undefined ? {} : { prTarget }) };
    this.#pullRequest = pullRequest;
    this.#lastPullRequestProbeAt = Date.now();
    if (changed) this.#ports.changed();
  }
}

function samePullRequest(left: PiPullRequestIdentity | null, right: PiPullRequestIdentity | null): boolean {
  return left?.number === right?.number && left?.url === right?.url;
}

async function readGitBranch(cwd: string, signal: AbortSignal): Promise<string | null> {
  if (!existsSync(cwd)) return null;
  const { readMetadataGit } = await import("../../../foundation/lifecycle/index.js");
  try { return (await readMetadataGit(["branch", "--show-current"], cwd, GIT_BRANCH_MAX_BUFFER_BYTES, signal)).trim() || null; }
  catch (error) {
    if (error instanceof Error && "stderr" in error && String(error.stderr).includes("not a git repository")) return null;
    throw error;
  }
}
