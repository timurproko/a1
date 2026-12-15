import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentSession, AgentSessionRuntime } from "@earendil-works/pi-coding-agent";
import { PiEngineRuntime, type PiEngineRuntimePorts, type PiRepositoryContextReader } from "../../../../src/integrations/pi/engine/session-runtime.js";
import type { PiPullRequestIdentity, PiPullRequestProbe } from "../../../../src/integrations/pi/engine/repository-pr.js";
import type { PiWorkflowHost } from "../../../../src/integrations/pi/engine/workflows.js";

afterEach(() => { vi.useRealTimers(); });

class FakeSession {
  readonly listeners = new Set<(event: unknown) => void>();
  readonly messages: unknown[] = [];
  readonly branchEntries: unknown[] = [];
  readonly sessionManager = {
    getSessionFile: () => this.file,
    getSessionId: () => this.id,
    getBranch: () => this.branchEntries,
  };
  readonly agent = {
    streamFunction: async (..._args: unknown[]): Promise<unknown> => ({
      result: async () => ({ stopReason: "stop" }),
      async *[Symbol.asyncIterator]() {},
    }),
  };
  readonly file: string | undefined;
  readonly id: string;
  constructor(file: string | undefined = undefined, id = "session-one") { this.file = file; this.id = id; }
  subscribe(listener: (event: unknown) => void): () => void { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  emit(event: unknown): void { for (const listener of this.listeners) listener(event); }
}

class FakeRuntime {
  readonly cwd = "D:/resolved";
  session = new FakeSession("D:/sessions/one.jsonl");
  rebind: ((session: FakeSession) => Promise<void>) | undefined;
  disposed = false;
  lastChangelog: string | undefined = "0.0.1";
  readonly diagnostics = [{ type: "warning", message: "runtime warning" }];
  readonly services = {
    diagnostics: [{ type: "error", message: "service error" }],
    settingsManager: {
      getLastChangelogVersion: () => this.lastChangelog,
      setLastChangelogVersion: (version: string) => { this.lastChangelog = version; },
      getCollapseChangelog: () => true,
      flush: async () => {},
    },
  };
  setRebindSession(rebind: (session: FakeSession) => Promise<void>): void { this.rebind = rebind; }
  async dispose(): Promise<void> { this.disposed = true; }
}

function harness(overrides: Partial<PiEngineRuntimePorts> = {}, options: {
  updates?: readonly string[];
  changelog?: string;
  signal?: AbortSignal;
  branch?: string | null;
  pullRequestProbe?: PiPullRequestProbe;
  pullRequestRefreshMs?: number;
  repositoryContextPollMs?: number;
  repositoryContextReader?: PiRepositoryContextReader;
  gitBranchReader?: (cwd: string) => Promise<string | null>;
} = {}) {
  const runtime = new FakeRuntime();
  const calls: string[] = [];
  const state = { disposed: false, blocked: false };
  const host: PiWorkflowHost = { copyText: async () => {}, runCommand: async () => ({ stdout: "", stderr: "" }), readChangelog: async () => options.changelog ?? "" };
  const engine = new PiEngineRuntime({
    cwd: "D:/work", agentDir: "D:/agent", sessionId: "owned-1", sessionPath: undefined, sessionSelection: undefined,
    sessionForkPrompt: undefined, projectTrustPrompt: undefined, createRuntime: async () => runtime as unknown as AgentSessionRuntime,
    checkPackageUpdates: options.updates === undefined ? undefined : async () => options.updates!,
    signal: options.signal ?? new AbortController().signal,
    markStartupPhase: async () => {},
    ...(options.gitBranchReader !== undefined
      ? { gitBranchReader: options.gitBranchReader }
      : options.branch === undefined ? {} : { gitBranchReader: async () => options.branch! }),
    ...(options.pullRequestProbe === undefined ? {} : { pullRequestProbe: options.pullRequestProbe }),
    ...(options.pullRequestRefreshMs === undefined ? {} : { pullRequestRefreshMs: options.pullRequestRefreshMs }),
    ...(options.repositoryContextPollMs === undefined ? {} : { repositoryContextPollMs: options.repositoryContextPollMs }),
    ...(options.repositoryContextReader === undefined ? {} : { repositoryContextReader: options.repositoryContextReader }),
    host,
  }, {
    disposed: () => state.disposed,
    started: () => { calls.push("started"); },
    rebindBlocked: () => state.blocked,
    sessionReplacing: () => { calls.push("replacing"); },
    sessionReplaced: session => { calls.push(`replaced:${(session as unknown as FakeSession).file}`); },
    rebound: () => { calls.push("rebound"); },
    event: event => { calls.push(`event:${String((event as { type: string }).type)}`); },
    compactionProgress: () => {},
    diagnostic: (severity, code, message) => { calls.push(`${severity}:${code}:${message.split("\n")[0]}`); },
    emitView: () => { calls.push("view"); },
    ...overrides,
  });
  return { engine, runtime, calls, state };
}

describe("PiEngineRuntime", () => {
  it("creates the runtime, reports startup diagnostics, and binds the first session under generation 1", async () => {
    const { engine, runtime, calls } = harness({}, { changelog: "## New" });
    expect(engine.started).toBe(false);
    expect(engine.cwd).toBe("D:/work");
    await engine.start();
    expect(engine.started).toBe(true);
    expect(engine.cwd).toBe("D:/resolved");
    expect(engine.session).toBe(runtime.session as unknown as AgentSession);
    expect([engine.generation, engine.bindingGeneration]).toEqual([1, 1]);
    expect(calls).toEqual(["started", "warning:engine-startup:runtime warning", "error:engine-startup:service error", "replacing", "replaced:D:/sessions/one.jsonl"]);
    expect(runtime.lastChangelog).toBe("0.0.1");
    expect(engine.currentSessionFile()).toBe("D:/sessions/one.jsonl");
  });

  it("announces the changelog only when the host asks, and records the version it showed", async () => {
    const { engine, runtime, calls } = harness({}, { changelog: "## New" });
    await engine.start();
    calls.length = 0;
    await engine.announceChangelog();
    expect(calls).toEqual(["info:changelog-collapsed:## New"]);
    expect(runtime.lastChangelog).not.toBe("0.0.1");
    calls.length = 0;
    await engine.announceChangelog();
    expect(calls).toEqual([]);
  });

  it("forwards events for the current generation only, and a runtime rebind replaces the session unless blocked", async () => {
    const { engine, runtime, calls, state } = harness();
    await engine.start();
    calls.length = 0;
    runtime.session.emit({ type: "agent_start" });
    const next = new FakeSession("D:/sessions/two.jsonl");
    state.blocked = true;
    await runtime.rebind!(next);
    expect(engine.generation).toBe(1);
    state.blocked = false;
    await runtime.rebind!(next);
    expect([engine.generation, engine.bindingGeneration]).toEqual([2, 2]);
    runtime.session.emit({ type: "stale" });
    next.emit({ type: "message_start" });
    expect(calls).toEqual(["event:agent_start", "replacing", "replaced:D:/sessions/two.jsonl", "rebound", "event:message_start"]);
    expect(runtime.session.listeners.size).toBe(0);
  });

  it("restores event and compaction observation when the same session resumes after overload", async () => {
    const progress: number[] = [];
    const { engine, runtime, calls } = harness({ compactionProgress: percent => { progress.push(percent); } });
    const session = runtime.session;
    session.branchEntries.push({ type: "compaction", summary: "xxxx" });
    session.agent.streamFunction = vi.fn(async () => {
      let resolveResult!: (value: { stopReason: "stop" }) => void;
      const result = new Promise<{ stopReason: "stop" }>(resolve => { resolveResult = resolve; });
      return {
        result: () => result,
        async *[Symbol.asyncIterator]() {
          yield { type: "text_delta", delta: "xx" };
          resolveResult({ stopReason: "stop" });
        },
      };
    });
    const configuredStreamFunction = session.agent.streamFunction;

    await engine.start();
    const initialWrapper = session.agent.streamFunction;
    expect(initialWrapper).not.toBe(configuredStreamFunction);
    calls.length = 0;

    engine.suspend();
    expect([engine.generation, engine.bindingGeneration]).toEqual([2, 1]);
    expect(session.agent.streamFunction).toBe(configuredStreamFunction);
    runtime.session.emit({ type: "dropped" });

    engine.resume();
    const resumedWrapper = session.agent.streamFunction;
    expect(resumedWrapper).not.toBe(configuredStreamFunction);
    expect(resumedWrapper).not.toBe(initialWrapper);
    engine.resume();
    expect(session.listeners.size).toBe(1);
    expect(session.agent.streamFunction).not.toBe(resumedWrapper);

    runtime.session.emit({ type: "kept" });
    engine.compactionStarted();
    expect(progress).toEqual([0]);
    await session.agent.streamFunction({}, {}, {});
    await vi.waitFor(() => { expect(progress).toEqual([0, 50, 100]); });
    engine.compactionEnded();
    expect(calls).toEqual(["event:kept"]);

    await engine.dispose();
    expect(runtime.disposed).toBe(true);
    expect(session.agent.streamFunction).toBe(configuredStreamFunction);
    runtime.session.emit({ type: "after-dispose" });
    expect(calls).toEqual(["event:kept"]);
    expect(engine.session).toBeDefined();
  });

  it("refreshes pull request identity serially, avoids unchanged views, and cancels pending work on disposal", async () => {
    vi.useFakeTimers();
    const pending: Array<{ resolve: (value: PiPullRequestIdentity | null) => void; signal: AbortSignal }> = [];
    const probe = vi.fn<PiPullRequestProbe>((_cwd, _branch, signal) => new Promise(resolve => { pending.push({ resolve, signal }); }));
    const { engine, calls } = harness({}, {
      branch: "feature/show-pr-id-status-bar",
      repositoryContextReader: async () => null,
      pullRequestProbe: probe,
      pullRequestRefreshMs: 60_000,
    });
    await engine.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(probe).toHaveBeenCalledTimes(1);
    expect(probe).toHaveBeenLastCalledWith("D:/resolved", "feature/show-pr-id-status-bar", expect.any(AbortSignal));
    expect(engine.repository.branch).toBeNull();
    expect(engine.repository.pullRequest).toBeNull();
    // Invariant: repository refresh publishes branch and PR together, never a partial footer.
    pending[0]!.resolve({ number: 540, url: "https://github.com/timurproko/a1/pull/540" });
    await vi.advanceTimersByTimeAsync(0);
    expect(engine.repository.pullRequest).toEqual({ number: 540, url: "https://github.com/timurproko/a1/pull/540" });
    expect(engine.repository.branch).toBe("feature/show-pr-id-status-bar");
    expect(calls.at(-1)).toBe("view");
    calls.length = 0;

    await vi.advanceTimersByTimeAsync(60_000);
    expect(probe).toHaveBeenCalledTimes(2);
    pending[1]!.resolve({ number: 540, url: "https://github.com/timurproko/a1/pull/540" });
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toEqual([]);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(probe).toHaveBeenCalledTimes(3);
    const late = pending[2]!;
    let disposalSettled = false;
    const disposal = engine.dispose().then(() => { disposalSettled = true; });
    expect(late.signal.aborted).toBe(true);
    await Promise.resolve();
    expect(disposalSettled).toBe(false);
    late.resolve({ number: 541, url: "https://github.com/timurproko/a1/pull/541" });
    await disposal;
    expect(engine.repository.pullRequest?.number).toBe(540);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(probe).toHaveBeenCalledTimes(3);
  });

  it("follows one session's associated repository, detects clearing, and keeps another session generation isolated", async () => {
    vi.useFakeTimers();
    let associated: { cwd: string; branch: string } | null = { cwd: "D:/worktrees/one", branch: "fix/one" };
    const contextReader = vi.fn<PiRepositoryContextReader>(async sessionId => sessionId === "session-one"
      ? associated
      : { cwd: "D:/worktrees/two", branch: "fix/two" });
    const branchReader = vi.fn(async (cwd: string) => cwd.endsWith("one") ? "fix/one" : cwd.endsWith("two") ? "fix/two" : "develop");
    const probe = vi.fn<PiPullRequestProbe>(async (_cwd, branch) => {
      if (branch === "fix/unrelated") return null;
      const number = branch === "fix/one" ? 551 : branch === "fix/two" ? 552 : branch === "fix/changed" ? 553 : 500;
      return { number, url: `https://github.com/timurproko/a1/pull/${number}` };
    });
    const { engine, runtime } = harness({}, {
      repositoryContextReader: contextReader,
      repositoryContextPollMs: 1_000,
      pullRequestRefreshMs: 60_000,
      gitBranchReader: branchReader,
      pullRequestProbe: probe,
    });
    await engine.start();
    await vi.waitFor(() => expect(engine.repository.pullRequest?.number).toBe(551));
    expect(engine.repository.cwd).toBe("D:/worktrees/one");
    expect(probe).toHaveBeenLastCalledWith("D:/worktrees/one", "fix/one", expect.any(AbortSignal));

    associated = { cwd: "D:/worktrees/one", branch: "fix/changed" };
    await vi.advanceTimersByTimeAsync(1_000);
    expect(engine.repository.pullRequest?.number).toBe(553);
    expect(probe).toHaveBeenLastCalledWith("D:/worktrees/one", "fix/changed", expect.any(AbortSignal));

    associated = { cwd: "D:/worktrees/unrelated", branch: "fix/unrelated" };
    await vi.advanceTimersByTimeAsync(1_000);
    expect(engine.repository.cwd).toBe("D:/worktrees/unrelated");
    expect(engine.repository.branch).toBe("fix/unrelated");
    expect(engine.repository.pullRequest).toBeNull();

    associated = null;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(engine.repository.cwd).toBe("D:/resolved");
    expect(engine.repository.branch).toBe("develop");
    expect(engine.repository.pullRequest?.number).toBe(500);

    const next = new FakeSession("D:/sessions/two.jsonl", "session-two");
    await runtime.rebind!(next);
    await vi.waitFor(() => expect(engine.repository.pullRequest?.number).toBe(552));
    expect(engine.repository.cwd).toBe("D:/worktrees/two");
    expect(contextReader).toHaveBeenLastCalledWith("session-two", "D:/sessions/two.jsonl", expect.any(AbortSignal));
    await engine.dispose();
  });

  it("announces package updates as an informational diagnostic and skips the probe once disposed", async () => {
    const { engine, calls, state } = harness({}, { updates: ["pi-mcp-adapter"] });
    await engine.start();
    calls.length = 0;
    await engine.announcePackageUpdates();
    expect(calls).toEqual(["info:package-updates:Package updates are available. Run a1 pi update --extensions", "view"]);
    state.disposed = true;
    calls.length = 0;
    await engine.announcePackageUpdates();
    expect(calls).toEqual([]);
  });

  it("announces no package updates once the host signal is aborted", async () => {
    const abort = new AbortController();
    const { engine, calls } = harness({}, { updates: ["pi-mcp-adapter"], signal: abort.signal });
    await engine.start();
    calls.length = 0;
    abort.abort();
    await engine.announcePackageUpdates();
    expect(calls).toEqual([]);
  });
});
