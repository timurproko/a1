import { AsyncLocalStorage } from "node:async_hooks";
import { spawn } from "node:child_process";
import { worktreeGitEnvironment } from "./worktree-git-environment.js";

interface Read {
  readonly source: string;
  readonly children: Set<{ readonly command: "git" | "gh"; readonly pid: number | undefined }>;
  finished: boolean;
  settled(): void;
}
interface SessionReads {
  readonly active: Set<Read>;
  notify?: (() => void) | undefined;
  paused: boolean;
}

const sessions = new Map<string, SessionReads>();
const currentRead = new AsyncLocalStorage<Read>();

function stateFor(sessionId: string): SessionReads {
  let state = sessions.get(sessionId);
  if (state === undefined) {
    state = { active: new Set(), paused: false };
    sessions.set(sessionId, state);
  }
  return state;
}

function forgetIdle(sessionId: string, state: SessionReads): void {
  if (!state.paused && state.active.size === 0 && sessions.get(sessionId) === state) sessions.delete(sessionId);
}

/** Admit one checkout-bound metadata phase; provider I/O belongs outside this scope. */
export async function withCheckoutMetadata<T>(sessionId: unknown, source: string, read: () => Promise<T>): Promise<T> {
  if (typeof sessionId !== "string" || sessionId === "") return await read();
  const state = stateFor(sessionId);
  if (state.paused || [...state.active].some(operation => operation.source === source)) {
    throw new Error("checkout metadata is paused or a previous probe is still exiting");
  }
  const operation: Read = {
    source, children: new Set(), finished: false,
    settled() {
      if (!operation.finished || operation.children.size > 0) return;
      state.active.delete(operation);
      state.notify?.();
      forgetIdle(sessionId, state);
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
    async drain(signal: AbortSignal, timeoutMs = 3_000): Promise<void> {
      signal.throwIfAborted();
      if (state.active.size === 0) return;
      const stopped = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
      await new Promise<void>((resolve, reject) => {
        const finish = (error?: unknown) => {
          state.notify = undefined;
          stopped.removeEventListener("abort", onAbort);
          if (error === undefined) resolve(); else reject(error);
        };
        const onAbort = () => {
          const extension = process.platform === "win32" ? ".exe" : "";
          const processes = [...state.active].flatMap(({ source, children }) => children.size === 0 ? [`${source} probe`]
            : [...children].map(({ command, pid }) => `${source} probe (${command}${extension}${pid === undefined ? "" : ` PID ${pid}`})`));
          finish(signal.aborted ? signal.reason : new Error(`Could not confirm exit of ${processes.join(", ")}; retry after the probe finishes`));
        };
        state.notify = () => { if (state.active.size === 0) finish(); };
        stopped.addEventListener("abort", onAbort, { once: true });
      });
    },
    resume(): void { state.paused = false; forgetIdle(sessionId, state); },
  };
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
