import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { withCheckoutMetadata } from "../../../../src/foundation/lifecycle/index.js";
import type { AgentSessionRuntime, SessionManager } from "../../../../src/integrations/pi/startup-public.js";
import type { PiWorktreeCwdReader } from "../../../../src/integrations/pi/engine/worktree-tools.js";
import { PiWorktreeTransitions } from "../../../../src/integrations/pi/engine/worktree-transitions.js";

async function fixture() {
  const scratch = resolve(".artifacts");
  await mkdir(scratch, { recursive: true });
  const root = await mkdtemp(join(scratch, "transition-fence-"));
  const conversation = async (sessionId: string) => {
    const sessionFile = join(root, `${sessionId}.jsonl`);
    await writeFile(sessionFile, "fixture\n");
    return { sessionId, sessionFile, waitForIdle: async () => {}, pendingMessageCount: 0,
      hasPendingBashMessages: false, isStreaming: false, isCompacting: false };
  };
  const a = await conversation(`a-${basename(root)}`);
  const b = await conversation(`b-${basename(root)}`);
  const applyControl = vi.fn<NonNullable<PiWorktreeCwdReader["applyControl"]>>(async (id, _file, request, prepare) => {
    await prepare(root);
    return request.action === "complete-worktree"
      ? { kind: "completing", cwd: join(root, id), startupRoot: root, branch: "fix/task" }
      : { kind: "unlinked", cwd: root };
  });
  const settleShell = vi.fn(async () => "cleanup called");
  const reader = Object.assign(async () => root, { applyControl, settleShell });
  const transitions = new PiWorktreeTransitions(reader, async cwd => ({ trust: { trusted: true },
    services: { cwd, resourceLoader: { getExtensions: () => ({ errors: [] }) } } } as never));
  onTestFinished(async () => { transitions.dispose(); await rm(root, { recursive: true, force: true, maxRetries: 5 }); });
  const machine = { cwd: root, session: a, services: { settingsManager: { isProjectTrusted: () => true } },
    switchSession: vi.fn(async () => ({ cancelled: false })) };
  const signal = new AbortController().signal;
  const settle = () => transitions.settle(machine as unknown as AgentSessionRuntime, signal);
  const queue = async (request: "unlink-worktree" | "complete-worktree") => {
    const current = machine.session;
    const manager = { getSessionId: () => current.sessionId, getSessionFile: () => current.sessionFile } as SessionManager;
    expect((await transitions.toolsReader(manager, root).control!({ action: request }, signal)).queued).toBe(true);
  };
  return { a, b, machine, queue, settle, applyControl, settleShell };
}

const expectPaused = (sessionId: string) => vi.waitFor(async () =>
  await expect(withCheckoutMetadata(sessionId, "admission check", async () => {})).rejects.toThrow("paused"));

describe("worktree transition drain guards", () => {
  it("discards a failed rollback fence before draining the next conversation", async () => {
    const f = await fixture();
    f.machine.switchSession.mockRejectedValueOnce(new Error("rebind failure")).mockRejectedValueOnce(new Error("restoration failure"));
    await f.queue("unlink-worktree");
    expect(await f.settle()).toContain("restoration failed");
    await expectPaused(f.a.sessionId);
    f.machine.session = f.b;
    const release = Promise.withResolvers<void>();
    const metadata = withCheckoutMetadata(f.b.sessionId, "automatic session naming", () => release.promise);
    await f.queue("complete-worktree");
    const completion = f.settle();
    try {
      await expectPaused(f.b.sessionId);
      await expect(withCheckoutMetadata(f.a.sessionId, "admission check", async () => {})).resolves.toBeUndefined();
      expect(f.applyControl).toHaveBeenCalledTimes(1);
      expect(f.settleShell).not.toHaveBeenCalled();
      release.resolve();
      expect(await completion).toContain("cleanup called");
      expect(f.settleShell).toHaveBeenCalledWith(f.b.sessionId, f.b.sessionFile, expect.any(AbortSignal));
    } finally { release.resolve(); await metadata; await completion; }
  });

  it.each(["active work", "queued input"])("keeps %s admitted during a drain instead of rebinding", async changed => {
    const f = await fixture();
    const release = Promise.withResolvers<void>();
    const metadata = withCheckoutMetadata(f.a.sessionId, "repository context", () => release.promise);
    await f.queue("unlink-worktree");
    const detachment = f.settle();
    try {
      await expectPaused(f.a.sessionId);
      if (changed === "queued input") f.a.pendingMessageCount = 1;
      else f.a.isStreaming = true;
      release.resolve();
      expect(await detachment).toContain(changed === "queued input" ? "pending messages were preserved" : "work started during the transition");
      expect(f.applyControl).not.toHaveBeenCalled();
      expect(f.machine.switchSession).not.toHaveBeenCalled();
      expect(f.machine.session).toBe(f.a);
    } finally { release.resolve(); await metadata; await detachment; }
  });
});
