import { describe, expect, it, onTestFinished, vi } from "vitest";
import { RepositoryMetadataPoller } from "../../../../src/integrations/pi/engine/repository-metadata.js";

function poller(branchReader: (cwd: string) => Promise<string | null>) {
  let generation = 1;
  let cwd = "D:/one";
  const changed = vi.fn();
  const instance = new RepositoryMetadataPoller({
    gitBranchReader: branchReader,
    pullRequestProbe: async (_cwd, branch) => ({ number: branch.length, url: `https://example.test/${branch}` }),
    repositoryContextPollMs: 60_000,
  }, {
    bindingGeneration: () => generation,
    sessionIdentity: () => ({ sessionId: undefined, sessionFile: undefined }),
    fallbackCwd: () => cwd,
    disposed: () => false,
    changed,
  });
  return {
    instance,
    changed,
    rebind(nextCwd: string) {
      generation += 1;
      cwd = nextCwd;
      instance.reset();
    },
  };
}

describe("RepositoryMetadataPoller", () => {
  it("publishes same-path association revisions and retains verified context on observation failure", async () => {
    let revision = "first";
    let unavailable = false;
    const changed = vi.fn();
    const instance = new RepositoryMetadataPoller({
      repositoryContextReader: async () => { if (unavailable) throw new Error("busy"); return { cwd: "D:/task", branch: "feature/task", revision }; },
      pullRequestProbe: async () => null, repositoryContextPollMs: 60_000,
    }, { bindingGeneration: () => 1, sessionIdentity: () => ({ sessionId: "session", sessionFile: "/session.jsonl" }),
      fallbackCwd: () => "D:/primary", disposed: () => false, changed });
    onTestFinished(() => instance.dispose());
    instance.start(); await vi.waitFor(() => expect(instance.revision).toBe("first"));
    revision = "reentered"; instance.refresh();
    await vi.waitFor(() => expect(instance.revision).toBe("reentered"));
    expect(changed).toHaveBeenCalledTimes(2);
    unavailable = true; instance.refresh(); await new Promise(resolve => setImmediate(resolve));
    expect(instance.cwd).toBe("D:/task"); expect(instance.revision).toBe("reentered");
    expect(changed).toHaveBeenCalledTimes(2);
  });
  it("drops a probe that was still running when a new session was bound", async () => {
    const first = Promise.withResolvers<string | null>();
    const reader = vi.fn<(cwd: string) => Promise<string | null>>()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue("feature/two");
    const { instance, changed, rebind } = poller(reader);
    onTestFinished(() => instance.dispose());

    instance.start();
    await vi.waitFor(() => expect(reader).toHaveBeenCalledOnce());
    rebind("D:/two");
    instance.refresh();
    first.resolve("feature/one");

    await vi.waitFor(() => expect(instance.branch).toBe("feature/two"));
    expect(instance.cwd).toBe("D:/two");
    expect(instance.pullRequest).toEqual({ number: 11, url: "https://example.test/feature/two" });
    expect(reader).toHaveBeenLastCalledWith("D:/two", expect.any(AbortSignal));
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("rejects a late context read during rebind and refreshes the surviving context on rollback", async () => {
    const late = Promise.withResolvers<{ cwd: string; branch: string }>();
    const selected = { cwd: "D:/task", branch: "retained" };
    const reader = vi.fn().mockResolvedValueOnce(selected).mockReturnValueOnce(late.promise).mockResolvedValue(selected);
    const pr = { number: 42, url: "https://github.com/owner/project/pull/42" };
    const probe = vi.fn().mockResolvedValueOnce(pr).mockResolvedValue(undefined);
    const instance = new RepositoryMetadataPoller({ repositoryContextReader: reader, pullRequestProbe: probe,
      pullRequestRefreshMs: 0, repositoryContextPollMs: 60_000,
    }, { bindingGeneration: () => 1, sessionIdentity: () => ({ sessionId: "rollback", sessionFile: "/saved" }),
      fallbackCwd: () => "D:/primary", disposed: () => false, changed: () => {} });
    try {
      instance.start();
      await vi.waitFor(() => expect(instance.pullRequest).toEqual(pr));
      instance.refresh();
      await vi.waitFor(() => expect(reader).toHaveBeenCalledTimes(2));
      instance.pauseForWorktreeTransition();
      instance.reset(); instance.refresh();
      late.resolve({ cwd: "D:/stale", branch: "stale" });
      await new Promise(resolve => setImmediate(resolve));
      expect(reader).toHaveBeenCalledTimes(2);
      expect(probe).toHaveBeenCalledTimes(1);
      instance.resumeAfterWorktreeTransition(false);
      await vi.waitFor(() => expect(probe).toHaveBeenCalledTimes(2));
      expect(probe).toHaveBeenLastCalledWith(selected.cwd, selected.branch, expect.any(AbortSignal));
      expect(instance.pullRequest).toEqual(pr);
    } finally { late.resolve(selected); await instance.dispose(); }
  });
  it("retains confirmed PR metadata on a transient failure but not across contexts", async () => {
    const confirmed = { number: 42, url: "https://github.com/owner/project/pull/42" };
    const probe = vi.fn().mockResolvedValueOnce(confirmed).mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(null).mockResolvedValueOnce(confirmed).mockResolvedValueOnce(undefined);
    let branch = "one";
    const instance = new RepositoryMetadataPoller({
      gitBranchReader: async () => branch, pullRequestProbe: probe, pullRequestRefreshMs: 0, repositoryContextPollMs: 60_000,
    }, { bindingGeneration: () => 1, sessionIdentity: () => ({ sessionId: undefined, sessionFile: undefined }),
      fallbackCwd: () => "D:/primary", disposed: () => false, changed: () => {} });
    onTestFinished(() => instance.dispose());
    instance.start();
    await vi.waitFor(() => expect(instance.pullRequest).toEqual(confirmed));
    instance.refresh(); await new Promise(resolve => setImmediate(resolve));
    expect(probe).toHaveBeenCalledTimes(2);
    expect(instance.pullRequest).toEqual(confirmed);
    instance.refresh(); await vi.waitFor(() => expect(instance.pullRequest).toBeNull());
    instance.refresh(); await vi.waitFor(() => expect(instance.pullRequest).toEqual(confirmed));
    branch = "two"; instance.refresh();
    await vi.waitFor(() => expect(instance.branch).toBe("two"));
    expect(instance.pullRequest).toBeNull();
  });
  it("does not probe before start or after disposal", async () => {
    const reader = vi.fn(async () => "main");
    const { instance } = poller(reader);

    instance.refresh();
    await instance.dispose();
    instance.refresh();

    expect(reader).not.toHaveBeenCalled();
    expect(instance.branch).toBeNull();
  });
});
