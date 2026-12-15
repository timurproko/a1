import { existsSync } from "node:fs";
import type { PiPullRequestIdentity, PiPullRequestProbe } from "./repository-pr.js";

const PULL_REQUEST_REFRESH_MS = 60_000;
const REPOSITORY_CONTEXT_POLL_MS = 5_000;
const GIT_BRANCH_MAX_BUFFER_BYTES = 4 * 1024;

interface PiRepositoryContextSelection {
  readonly cwd: string;
  readonly branch: string;
  readonly revision?: string;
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
  #selection: { branch: string | null; revision: string | null } = { branch: null, revision: null };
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

  /** Stop polling and give any admitted CLI children a bounded window to release their cwd. */
  async dispose(): Promise<void> {
    this.#mode = "stopped";
    this.#interrupt();
    await this.#task;
    const { waitForCheckoutMetadataExit } = await import("../../../foundation/lifecycle/index.js");
    // Platform: on Windows an aborted read can still pin the caller's checkout until the native child exits.
    await waitForCheckoutMetadataExit(this).catch(() => undefined);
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
      const { nextCwd, nextBranch, nextRevision } = await withCheckoutMetadata(sessionId, "repository context", async () => {
        const selected = typeof sessionId === "string" && sessionId && typeof sessionFile === "string" && sessionFile
          ? await this.#contextReader(sessionId, sessionFile, controller.signal) : null;
        controller.signal.throwIfAborted();
        const nextCwd = selected?.cwd ?? this.#ports.fallbackCwd();
        return { nextCwd, nextRevision: selected?.revision ?? null,
          nextBranch: selected === null ? await this.#branchReader(nextCwd, controller.signal).catch(() => null) : selected.branch };
      }, this);
      if (!this.#current(controller, generation)) return;
      const metadataChanged = nextCwd !== this.#cwd || nextBranch !== this.#selection.branch || nextRevision !== this.#selection.revision;
      const remoteDue = metadataChanged || this.#lastPullRequestProbeAt === null
        || Date.now() - this.#lastPullRequestProbeAt >= this.#pullRequestRefreshMs;
      if (remoteDue) {
        const prior = metadataChanged ? null : this.#pullRequest;
        const result = nextBranch === null ? null : await this.#lookup(nextCwd, nextBranch, sessionId, controller.signal, prior);
        if (!this.#current(controller, generation)) return;
        this.#apply(nextCwd, nextBranch, result === undefined ? prior : result, nextRevision);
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

  async #lookup(cwd: string, branch: string, sessionId: unknown, signal: AbortSignal, prior: PiPullRequestIdentity | null): Promise<PiPullRequestIdentity | null | undefined> {
    try {
      const { withCheckoutMetadata } = await import("../../../foundation/lifecycle/index.js");
      const probe = this.#pullRequestProbe ?? (async () => (await import("./repository-pr.js"))
        .readPullRequest(cwd, branch, signal, process.env, { confirmed: prior ?? undefined }));
      signal.throwIfAborted();
      return await withCheckoutMetadata(sessionId, "pull-request", () => probe(cwd, branch, signal), this);
    } catch { return undefined; }
  }

  #apply(cwd: string, branch: string | null, pullRequest: PiPullRequestIdentity | null, revision: string | null): void {
    const changed = cwd !== this.#cwd || branch !== this.#selection.branch || revision !== this.#selection.revision || !samePullRequest(this.#pullRequest, pullRequest);
    this.#cwd = cwd;
    this.#selection = { branch, revision };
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
  const { readMetadataCommand } = await import("../../../foundation/lifecycle/index.js");
  return (await readMetadataCommand("git", ["branch", "--show-current"], {
    cwd, maxBuffer: GIT_BRANCH_MAX_BUFFER_BYTES, timeout: 5_000, signal,
  })).trim() || null;
}
