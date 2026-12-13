import { existsSync } from "node:fs";
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SessionManager, type SessionInfo } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openSelectedPiSession } from "../../../../src/integrations/pi/engine/session-selection.js";
import { acquireSessionWriter } from "../../../../src/foundation/session-writer-lock/index.js";

const roots: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })));
});

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "a1-session-selection-"));
  roots.push(root);
  const cwd = join(root, "work");
  const other = join(root, "other");
  const store = join(root, "session's store");
  await Promise.all([mkdir(cwd), mkdir(other), mkdir(store)]);
  vi.stubEnv("PI_CODING_AGENT_DIR", join(root, ".a1", "agent"));
  vi.stubEnv("PI_CODING_AGENT_SESSION_DIR", undefined);
  return { root, cwd, other, store };
}

async function save(path: string, cwd: string, id = "saved-id") {
  await writeFile(path, [
    { type: "session", version: 3, id, timestamp: "2026-01-01T00:00:00Z", cwd },
    { type: "message", id: "u1", parentId: null, timestamp: "2026-01-01T00:00:01Z", message: { role: "user", content: `history-${id}`, timestamp: 1 } },
  ].map(entry => JSON.stringify(entry)).join("\n") + "\n");
}

function api() {
  return {
    list: vi.fn<typeof SessionManager.list>(),
    listAll: vi.fn<typeof SessionManager.listAll>(),
    open: vi.fn(SessionManager.open.bind(SessionManager)),
    forkFrom: vi.fn(SessionManager.forkFrom.bind(SessionManager)),
  };
}

describe("public CLI session selection", () => {
  it("opens relative files from invoking cwd and preserves header cwd and identity", async () => {
    const { cwd, other } = await fixture();
    const path = join(cwd, "saved.jsonl");
    await save(path, other);
    const manager = await openSelectedPiSession({ cwd, selection: { target: "./saved.jsonl" } });
    expect(manager.getSessionFile()).toBe(path);
    expect(manager.getCwd()).toBe(other);
    expect(manager.getSessionId()).toBe("saved-id");
    expect(manager.buildSessionContext().messages).toMatchObject([{ role: "user", content: "history-saved-id" }]);
  });

  it("uses real custom-store filtering, explicit precedence, and environment fallback", async () => {
    const { root, cwd, other, store } = await fixture();
    await save(join(store, "local.jsonl"), cwd, "local-id");
    await save(join(store, "foreign.jsonl"), other, "foreign-id");
    vi.stubEnv("PI_CODING_AGENT_SESSION_DIR", join(root, "wrong-store"));
    const selected = await openSelectedPiSession({ cwd: root, selection: { target: join(store, "local.jsonl"), sessionDir: "session's store" } });
    expect(selected.getSessionDir()).toBe(store);
    const local = await openSelectedPiSession({ cwd, selection: { target: "local", sessionDir: store } });
    expect(local.getSessionId()).toBe("local-id");
    vi.stubEnv("PI_CODING_AGENT_SESSION_DIR", store);
    expect((await openSelectedPiSession({ cwd, selection: { target: "local" } })).getSessionId()).toBe("local-id");
    const forkPrompt = vi.fn(async () => false);
    await expect(openSelectedPiSession({ cwd, selection: { target: "foreign" }, forkPrompt })).rejects.toMatchObject({ exitCode: 0 });
    expect(forkPrompt).toHaveBeenCalledExactlyOnceWith({ sourceCwd: other });
  });

  it("asks about a session open in another A1 process as such, not as a different project", async () => {
    const { cwd } = await fixture();
    const path = join(cwd, "held.jsonl");
    await save(path, cwd, "held-id");
    const held = acquireSessionWriter(path);
    try {
      const forkPrompt = vi.fn(async () => false);
      await expect(openSelectedPiSession({ cwd, selection: { target: path }, forkPrompt, guardWriter: true }))
        .rejects.toThrow("session is open in another A1 process");
      expect(forkPrompt).toHaveBeenCalledExactlyOnceWith({ sourceCwd: cwd, reason: "open-elsewhere" });
    } finally {
      held.release();
    }
  });

  it("treats canonical filesystem aliases as the same project", async () => {
    const { root, cwd, store } = await fixture();
    const alias = join(root, "work-alias");
    await symlink(cwd, alias, process.platform === "win32" ? "junction" : "dir");
    const path = join(store, "aliased.jsonl");
    await save(path, alias, "aliased-id");
    const sessions = api();
    sessions.list.mockResolvedValue([]);
    sessions.listAll.mockResolvedValue([{ id: "aliased-id", path, cwd: alias }] as SessionInfo[]);
    const forkPrompt = vi.fn(async () => false);

    const selected = await openSelectedPiSession({ cwd, selection: { target: "aliased-id", sessionDir: store }, sessions, forkPrompt });

    expect(selected.getSessionId()).toBe("aliased-id");
    expect(forkPrompt).not.toHaveBeenCalled();
  });

  it("uses the selected A1 profile for default lookup and never falls back to Pi", async () => {
    const { root, cwd } = await fixture();
    const manager = SessionManager.create(cwd);
    // Compatibility: Pi 1.10 allocates session paths lazily; the fixture creates the directory before writing.
    await mkdir(manager.getSessionDir(), { recursive: true });
    await save(manager.getSessionFile()!, cwd, "default-id");
    expect((await openSelectedPiSession({ cwd, selection: { target: "default-id" } })).getSessionFile()).toBe(manager.getSessionFile());
    const piStore = join(root, ".pi", "agent", "sessions", "foreign");
    await mkdir(piStore, { recursive: true });
    await save(join(piStore, "only-pi.jsonl"), cwd, "only-pi");
    await expect(openSelectedPiSession({ cwd, selection: { target: "only-pi" } })).rejects.toMatchObject({ exitCode: 1, message: "No session found matching 'only-pi'" });
    expect(existsSync(join(cwd, "only-pi"))).toBe(false);
  });

  it("prefers local exact before prefix, local prefix before global exact, and pinned first-prefix ordering", async () => {
    const { cwd, store } = await fixture();
    const firstPath = join(store, "first.jsonl");
    const exactPath = join(store, "exact.jsonl");
    await save(firstPath, cwd, "short-prefix-first");
    await save(exactPath, cwd, "short");
    const sessions = api();
    sessions.list.mockResolvedValue([
      { id: "short-prefix-first", path: firstPath, cwd },
      { id: "short", path: exactPath, cwd },
    ] as SessionInfo[]);
    expect((await openSelectedPiSession({ cwd, selection: { target: "short" }, sessions })).getSessionId()).toBe("short");
    sessions.list.mockResolvedValue([
      { id: "short-prefix-first", path: firstPath, cwd },
      { id: "short-prefix-second", path: exactPath, cwd },
    ] as SessionInfo[]);
    expect((await openSelectedPiSession({ cwd, selection: { target: "short" }, sessions })).getSessionId()).toBe("short-prefix-first");
    expect(sessions.listAll).not.toHaveBeenCalled();
  });

  it("forks only a confirmed global ID and preserves the source bytes", async () => {
    const { cwd, other, store } = await fixture();
    const path = join(store, "foreign.jsonl");
    await save(path, other);
    const before = await readFile(path, "utf8");
    const forkPrompt = vi.fn(async () => true);
    const manager = await openSelectedPiSession({ cwd, selection: { target: "saved-id", sessionDir: store }, forkPrompt });
    expect(forkPrompt).toHaveBeenCalledExactlyOnceWith({ sourceCwd: other });
    expect(manager.getSessionId()).not.toBe("saved-id");
    expect(manager.getCwd()).toBe(cwd);
    expect(manager.getHeader()?.parentSession).toBe(path);
    expect(manager.buildSessionContext().messages[0]).toMatchObject({ content: "history-saved-id" });
    expect(await readFile(path, "utf8")).toBe(before);
  });

  it.each(["continue", "fork", "cancel"] as const)("recovers a missing startup directory with %s without changing the source", async choice => {
    const { cwd, root, store } = await fixture();
    const source = join(store, "gone.jsonl");
    const missing = join(root, "gone");
    await save(source, missing);
    const before = await readFile(source, "utf8");
    const forkPrompt = vi.fn(async () => choice);
    const selected = openSelectedPiSession({ cwd, selection: { target: source, sessionDir: store }, forkPrompt });
    if (choice === "cancel") {
      await expect(selected).rejects.toMatchObject({ exitCode: 0, message: "Session resume cancelled." });
    } else {
      const manager = await selected;
      expect(manager.getCwd()).toBe(cwd);
      expect(manager.getSessionId() === "saved-id").toBe(choice === "continue");
      expect(manager.buildSessionContext().messages[0]).toMatchObject({ content: "history-saved-id" });
      expect((await openSelectedPiSession({ cwd, selection: { target: manager.getSessionFile()!, sessionDir: store }, forkPrompt })).getSessionId()).toBe(manager.getSessionId());
      expect(forkPrompt).toHaveBeenCalledTimes(choice === "continue" ? 2 : 1);
    }
    expect(forkPrompt).toHaveBeenCalledWith({ sourceCwd: missing, fallbackCwd: cwd });
    expect(await readFile(source, "utf8")).toBe(before);
  });

  it("keeps a legacy boolean fork callback compatible for a missing-folder global ID", async () => {
    const { cwd, root, store } = await fixture();
    await save(join(store, "gone.jsonl"), join(root, "gone"));
    const selected = await openSelectedPiSession({ cwd, selection: { target: "saved-id", sessionDir: store }, forkPrompt: async () => true });
    expect(selected.getSessionId()).not.toBe("saved-id");
    expect(selected.getCwd()).toBe(cwd);
  });

  it("offers missing-folder choices for a global ID instead of the ordinary cross-project fork question", async () => {
    const { cwd, root, store } = await fixture();
    await save(join(store, "gone.jsonl"), join(root, "gone"));
    const forkPrompt = vi.fn(async () => "continue" as const);
    const selected = await openSelectedPiSession({ cwd, selection: { target: "saved-id", sessionDir: store }, forkPrompt });
    expect(selected.getSessionId()).toBe("saved-id");
    expect(forkPrompt).toHaveBeenCalledExactlyOnceWith({ sourceCwd: join(root, "gone"), fallbackCwd: cwd });
  });

  it.each(["", "not json", '{"type":"not-session"}\n'])("rejects empty/invalid existing files without modifying them (%j)", async content => {
    const { cwd } = await fixture();
    const path = join(cwd, "invalid.jsonl");
    await writeFile(path, content);
    await expect(openSelectedPiSession({ cwd, selection: { target: path } })).rejects.toMatchObject({ exitCode: 1 });
    expect(await readFile(path, "utf8")).toBe(content);
  });

  it("rejects missing files, directories and missing header cwd without creating replacement files", async () => {
    const { cwd, root } = await fixture();
    const path = join(cwd, "missing.jsonl");
    await expect(openSelectedPiSession({ cwd, selection: { target: path } })).rejects.toThrow("does not exist");
    expect(existsSync(path)).toBe(false);
    await expect(openSelectedPiSession({ cwd, selection: { target: `${cwd}/` } })).rejects.toThrow("not a regular file");
    await save(path, join(root, "missing-cwd"));
    await expect(openSelectedPiSession({ cwd, selection: { target: path } })).rejects.toThrow("Session working directory does not exist");
  });

  it("handles an unreadable target and a deterministic disappearing-file race as failures", async () => {
    const { cwd } = await fixture();
    const path = join(cwd, "saved.jsonl");
    await save(path, cwd);
    const sessions = api();
    sessions.open.mockImplementationOnce(() => { throw Object.assign(new Error("permission denied"), { code: "EACCES" }); });
    await expect(openSelectedPiSession({ cwd, selection: { target: path }, sessions })).rejects.toMatchObject({ exitCode: 1, message: expect.stringContaining("permission denied") });
    sessions.list.mockImplementationOnce(async () => {
      await rm(path);
      return [{ id: "saved-id", path, cwd }] as SessionInfo[];
    });
    await expect(openSelectedPiSession({ cwd, selection: { target: "saved-id" }, sessions })).rejects.toThrow("does not exist");
    expect(existsSync(path)).toBe(false);
    expect(sessions.open).toHaveBeenCalledTimes(1);
  });
});
