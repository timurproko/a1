import { describe, expect, it, vi } from "vitest";
import type { ComposedSessionBackend } from "../../src/composition/session-backend.js";
import type { OwnedSettingsManager } from "../../src/ui/settings/manager.js";

type WithContext = (consume: () => unknown, signal: AbortSignal) => Promise<unknown>;
const observed = vi.hoisted(() => ({ imports: 0, constructed: 0, disposed: 0, enabled: undefined as (() => boolean) | undefined,
  withContext: undefined as WithContext | undefined, observe: vi.fn() }));
vi.mock("../../src/foundation/lifecycle/session-repository-context.js", async importOriginal => ({
  ...await importOriginal<typeof import("../../src/foundation/lifecycle/session-repository-context.js")>(),
  withSessionRepositoryObservation: observed.observe,
}));
vi.mock("../../src/features/session-naming/index.js", () => {
  observed.imports++;
  return { SessionNamingController: class {
    constructor(options: { enabled: () => boolean; withContext: WithContext }) {
      observed.constructed++; observed.enabled = options.enabled; observed.withContext = options.withContext;
    }
    settingsChanged() {}
    dispose() { observed.disposed++; }
  } };
});
import { bindAutomaticSessionNaming } from "../../src/composition/session-naming.js";
import { pauseCheckoutMetadata } from "../../src/foundation/lifecycle/index.js";

describe("profile-scoped naming loading", () => {
  it("does not load A1 naming for comparison or absent owners and awaits eligible binding", async () => {
    const missing = {} as ComposedSessionBackend;
    (await bindAutomaticSessionNaming(missing, null, false)).dispose();
    (await bindAutomaticSessionNaming(missing, null, true)).dispose();
    expect(observed.imports).toBe(0);
    let override: boolean | null = false;
    const backend = { identity: { currentSessionFile: () => "session.jsonl" }, naming: { state: () => ({ autoName: override }) } } as unknown as ComposedSessionBackend;
    const release = vi.fn();
    const settings = { value: () => true, onChange: () => release } as unknown as OwnedSettingsManager;
    const bound = await bindAutomaticSessionNaming(backend, settings, true);
    expect(observed.imports).toBe(1);
    expect(observed.constructed).toBe(1);
    expect(observed.enabled?.()).toBe(false);
    override = null; expect(observed.enabled?.()).toBe(true);
    bound.dispose(); bound.dispose();
    expect(observed.disposed).toBe(1);
    expect(release).toHaveBeenCalledOnce();
  });

  it("registers naming's checkout validation and refuses fresh naming reads during a transition", async () => {
    const backend = { identity: { currentHistorySessionId: () => "naming-fence", currentSessionFile: () => "session.jsonl" },
      naming: {} } as unknown as ComposedSessionBackend;
    const bound = await bindAutomaticSessionNaming(backend, null, true);
    const running = Promise.withResolvers<void>();
    observed.observe.mockReturnValueOnce(running.promise);
    const signal = new AbortController().signal;
    const lookup = observed.withContext!(() => true, signal);
    await vi.waitFor(() => expect(observed.observe).toHaveBeenCalledOnce());
    const paused = pauseCheckoutMetadata("naming-fence");
    try {
      await expect(observed.withContext!(() => true, signal)).rejects.toThrow("paused");
      await expect(paused.drain(signal, 30)).rejects.toThrow("automatic session naming Git probe");
      running.resolve();
      await lookup;
      await expect(paused.drain(signal, 30)).resolves.toBeUndefined();
      expect(observed.observe).toHaveBeenCalledOnce();
    } finally { running.resolve(); await lookup; paused.resume(); bound.dispose(); }
  });
});
