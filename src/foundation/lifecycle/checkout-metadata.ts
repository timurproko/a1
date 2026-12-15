import { AsyncLocalStorage } from "node:async_hooks";
import { spawn } from "node:child_process";
import { worktreeGitEnvironment } from "./worktree-git-environment.js";

interface Read {
  readonly source: string;
  readonly owner: object | undefined;
  readonly children: Set<{ readonly command: "git" | "gh"; readonly pid: number | undefined }>;
  readonly listeners: Set<() => void>;
  finished: boolean;
  settled(): void;
}
interface SessionReads {
  readonly active: Set<Read>;
  paused: boolean;
}

const sessions = new Map<string | object, SessionReads>();
const currentRead = new AsyncLocalStorage<Read>();

function stateFor(sessionId: string | object): SessionReads {
  let state = sessions.get(sessionId);
  if (state === undefined) {
    state = { active: new Set(), paused: false };
    sessions.set(sessionId, state);
  }
  return state;
}

function forgetIdle(sessionId: string | object, state: SessionReads): void {
  if (!state.paused && state.active.size === 0 && sessions.get(sessionId) === state) sessions.delete(sessionId);
}

/** Admit one checkout-bound metadata phase; provider I/O belongs outside this scope. */
export async function withCheckoutMetadata<T>(sessionId: unknown, source: string, read: () => Promise<T>, owner?: object): Promise<T> {
  const key = typeof sessionId === "string" && sessionId !== "" ? sessionId : owner;
  if (key === undefined) return await read();
  const state = stateFor(key);
  if (state.paused || [...state.active].some(operation => operation.source === source)) {
    throw new Error("checkout metadata is paused or a previous probe is still exiting");
  }
  const operation: Read = {
    source, owner, children: new Set(), listeners: new Set(), finished: false,
    settled() {
      if (!operation.finished || operation.children.size > 0) return;
      state.active.delete(operation);
      for (const listener of operation.listeners) listener();
      operation.listeners.clear();
      forgetIdle(key, state);
    },
  };
  state.active.add(operation);
  try { return await currentRead.run(operation, read); }
  finally { operation.finished = true; operation.settled(); }
}

/** Keep naming and repository polling out until the attachment has committed or rolled back. */
export function pauseCheckoutMetadata(sessionId: string) {
  const state = stateFor(sessionId);
  state.paused = true;
  return {
    drain: (signal: AbortSignal, timeoutMs = 3_000) => drainReads([...state.active], timeoutMs, signal),
    resume(): void { state.paused = false; forgetIdle(sessionId, state); },
  };
}

/** Shutdown joins the poller's native children, including those from an earlier binding. */
export async function waitForCheckoutMetadataExit(owner: object): Promise<void> {
  const reads = [...sessions.values()].flatMap(state => [...state.active].filter(read => read.owner === owner));
  await drainReads(reads, 3_000);
}

async function drainReads(reads: readonly Read[], timeoutMs: number, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  if (reads.length === 0) return;
  await new Promise<void>((resolve, reject) => {
    const pending = new Set(reads);
    const finish = (error?: unknown) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      for (const read of pending) read.listeners.delete(onSettled);
      if (error === undefined) resolve(); else reject(error);
    };
    const onSettled = () => {
      for (const read of pending) {
        if (!read.finished || read.children.size > 0) continue;
        pending.delete(read);
        read.listeners.delete(onSettled);
      }
      if (pending.size === 0) finish();
    };
    const onAbort = () => finish(signal?.reason);
    const timer = setTimeout(() => {
      const extension = process.platform === "win32" ? ".exe" : "";
      const processes = [...pending].flatMap(({ source, children }) => children.size === 0 ? [`${source} probe`]
        : [...children].map(({ command, pid }) => `${source} probe (${command}${extension}${pid === undefined ? "" : ` PID ${pid}`})`));
      finish(new Error(`Could not confirm exit of ${processes.join(", ")}; retry after the probe finishes`));
    }, timeoutMs);
    signal?.addEventListener("abort", onAbort, { once: true });
    for (const read of pending) read.listeners.add(onSettled);
  });
}

export async function readMetadataGit(args: readonly string[], cwd: string, maxBuffer: number, signal?: AbortSignal): Promise<string> {
  return await readMetadataCommand("git", args, { cwd, maxBuffer, timeout: 5_000, signal, env: worktreeGitEnvironment() });
}

interface MetadataCommandOptions {
  readonly cwd: string;
  readonly maxBuffer: number;
  readonly timeout: number;
  readonly signal?: AbortSignal | undefined;
  readonly env?: NodeJS.ProcessEnv;
}

/** Let a native CLI shim finish instead of cancelling it ahead of its child. */
export async function readMetadataCommand(command: "git" | "gh", args: readonly string[], options: MetadataCommandOptions): Promise<string> {
  const { signal, timeout, maxBuffer, cwd, env } = options;
  signal?.throwIfAborted();
  const read = currentRead.getStore();
  if (read?.finished) throw new Error("checkout metadata read already finished");
  if (read === undefined) {
    const [{ execFile }, { promisify }] = await Promise.all([import("node:child_process"), import("node:util")]);
    signal?.throwIfAborted();
    return (await promisify(execFile)(command, [...args], {
      cwd, env, windowsHide: true, timeout, maxBuffer, encoding: "utf8", signal,
    })).stdout;
  }
  const deadline = AbortSignal.timeout(timeout);
  const stopped = signal === undefined ? deadline : AbortSignal.any([signal, deadline]);
  return await new Promise<string>((resolve, reject) => {
    const child = spawn(command, [...args], { cwd, env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    const processIdentity = { command, pid: child.pid };
    read.children.add(processIdentity);
    const out = boundedOutput(maxBuffer), err = boundedOutput(maxBuffer);
    let failure: Error | undefined;
    const onAbort = () => {
      // Platform: cancelling the reader does not kill a launcher ahead of its real CLI child.
      // The exit fence still owns the child until close, but it no longer keeps A1 alive by itself.
      child.unref();
      for (const stream of [child.stdout, child.stderr]) {
        if ("unref" in stream && typeof stream.unref === "function") stream.unref();
      }
      reject(stopped.reason);
    };
    stopped.addEventListener("abort", onAbort, { once: true });
    child.stdout.on("data", out.append);
    child.stderr.on("data", err.append);
    child.once("error", error => { failure = error; });
    child.once("close", code => {
      stopped.removeEventListener("abort", onAbort);
      read.children.delete(processIdentity);
      read.settled();
      if (failure !== undefined) reject(failure);
      else if (code !== 0 || out.overflowed()) reject(Object.assign(new Error("metadata command failed"), { code, stderr: err.text() }));
      else resolve(out.text());
    });
  });
}

function boundedOutput(limit: number) {
  const chunks: Buffer[] = [];
  let length = 0;
  return {
    append(chunk: Buffer): void {
      if (length < limit) chunks.push(chunk.subarray(0, limit - length));
      length = Math.min(limit + 1, length + chunk.length);
    },
    overflowed: () => length > limit,
    text: () => Buffer.concat(chunks).toString("utf8"),
  };
}
