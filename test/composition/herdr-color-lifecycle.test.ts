import * as fs from "node:fs/promises";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import installFixtureLifecycle from "./fixtures/herdr-color-lifecycle.js";

vi.mock("node:fs/promises", async original => ({ ...await original<typeof fs>() }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("FIXTURE_AUDIT", "fixture-audit");
  vi.stubEnv("FIXTURE_CONTROL", "fixture-control");
  vi.stubEnv("FIXTURE_RUNTIME_ID_KEY", "FIXTURE_NATIVE_RUNTIME");
  vi.stubEnv("FIXTURE_NATIVE_RUNTIME", "runtime-id");
  vi.spyOn(fs, "appendFile").mockResolvedValue();
  vi.spyOn(fs, "writeFile").mockResolvedValue();
  vi.spyOn(fs, "readFile").mockResolvedValue("");
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllEnvs(); });

function lifecycle() {
  const context = { sessionManager: { getSessionId: () => "session-id" }, shutdown: vi.fn() };
  type Handler = (event: { reason: string }, ctx: typeof context) => void | Promise<void>;
  const handlers = new Map<string, Handler>();
  const sendUserMessage = vi.fn();
  installFixtureLifecycle({
    registerCommand: vi.fn(),
    on: (event: string, handler: Handler) => { handlers.set(event, handler); },
    sendUserMessage,
  } as unknown as ExtensionAPI);
  return {
    start: () => handlers.get("session_start")!({ reason: "new" }, context),
    shutdown: () => handlers.get("session_shutdown")!({ reason: "quit" }, context),
    context,
    sendUserMessage,
  };
}

describe("packaged color fixture lifecycle", () => {
  it("does not start a polling timer after shutdown during the startup delay", async () => {
    const fixture = lifecycle();
    const starting = fixture.start();
    await fixture.shutdown();
    await vi.advanceTimersByTimeAsync(25);
    await starting;

    expect(vi.getTimerCount()).toBe(0);
    expect(fs.appendFile).not.toHaveBeenCalled();
  });

  it("does not start a polling timer after shutdown during the audit write", async () => {
    const audit = Promise.withResolvers<void>();
    vi.mocked(fs.appendFile).mockReturnValue(audit.promise);
    const fixture = lifecycle();
    const starting = fixture.start();
    await vi.advanceTimersByTimeAsync(25);
    expect(fs.appendFile).toHaveBeenCalledOnce();
    await fixture.shutdown();
    audit.resolve();
    await starting;

    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps only the latest startup timer when an older audit finishes late", async () => {
    const audit = Promise.withResolvers<void>();
    vi.mocked(fs.appendFile).mockReturnValueOnce(audit.promise);
    const fixture = lifecycle();
    const first = fixture.start();
    await vi.advanceTimersByTimeAsync(25);
    const second = fixture.start();
    await vi.advanceTimersByTimeAsync(25);
    await second;
    audit.resolve();
    await first;

    expect(vi.getTimerCount()).toBe(1);
    await fixture.shutdown();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["stop", "replace"])("keeps the active %s control and clears its timer on shutdown", async action => {
    vi.mocked(fs.readFile).mockResolvedValueOnce(action);
    const fixture = lifecycle();
    const starting = fixture.start();
    await vi.advanceTimersByTimeAsync(25);
    await starting;
    expect(vi.getTimerCount()).toBe(1);
    expect(fs.appendFile).toHaveBeenCalledWith("fixture-audit", JSON.stringify({ reason: "new", session: "session-id", runtime: "runtime-id" }) + "\n");
    await vi.advanceTimersByTimeAsync(50);

    expect(fs.writeFile).toHaveBeenCalledWith("fixture-control", "");
    expect(fixture.context.shutdown).toHaveBeenCalledTimes(action === "stop" ? 1 : 0);
    expect(fixture.sendUserMessage).toHaveBeenCalledTimes(action === "replace" ? 1 : 0);
    if (action === "replace") expect(fixture.sendUserMessage).toHaveBeenCalledWith("/fixture-replace", { expandPromptTemplates: true });
    await fixture.shutdown();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("drains a pending control write before replacement and ignores its old action", async () => {
    const write = Promise.withResolvers<void>();
    vi.mocked(fs.readFile).mockResolvedValueOnce("stop");
    vi.mocked(fs.writeFile).mockReturnValueOnce(write.promise);
    const fixture = lifecycle();
    const starting = fixture.start();
    await vi.advanceTimersByTimeAsync(25);
    await starting;
    await vi.advanceTimersByTimeAsync(50);
    expect(fs.writeFile).toHaveBeenCalledOnce();
    let stopped = false;
    const stopping = Promise.resolve(fixture.shutdown()).then(() => { stopped = true; });
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toBe(false);
    write.resolve();
    await stopping;

    expect(stopped).toBe(true);
    expect(fixture.context.shutdown).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not consume an obsolete control read after shutdown", async () => {
    const action = Promise.withResolvers<string>();
    vi.mocked(fs.readFile).mockReturnValue(action.promise);
    const fixture = lifecycle();
    const starting = fixture.start();
    await vi.advanceTimersByTimeAsync(25);
    await starting;
    await vi.advanceTimersByTimeAsync(50);
    expect(fs.readFile).toHaveBeenCalledOnce();
    const stopping = fixture.shutdown();
    action.resolve("stop");
    await stopping;
    await vi.advanceTimersByTimeAsync(0);

    expect(fs.writeFile).not.toHaveBeenCalled();
    expect(fixture.context.shutdown).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
