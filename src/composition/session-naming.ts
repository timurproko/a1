import type { OwnedSettingsManager } from "../ui/settings/manager.js";
import type { ComposedSessionBackend } from "./session-backend.js";

/** Connect product policy to the engine and consume verified context under lifecycle coordination. */
export async function bindAutomaticSessionNaming(backend: ComposedSessionBackend, settings: OwnedSettingsManager | null, bare: boolean) {
  if (!bare || !backend.naming) return { dispose() {} };
  // Rationale: comparison sessions never need A1 naming; load it only for an eligible product profile.
  const { SessionNamingController } = await import("../features/session-naming/index.js");
  const naming = new SessionNamingController({
    backend, naming: backend.naming,
    enabled: () => backend.identity.currentSessionFile() !== null && (backend.naming?.state()?.autoName ?? settings?.value("sessionAutoName") ?? true),
    format: () => settings?.value("sessionNameFormat") ?? "sentence",
    withContext: async (consume, signal) => {
      const sessionId = backend.identity.currentHistorySessionId();
      const sessionFile = backend.identity.currentSessionFile();
      if (!sessionId || !sessionFile) throw new Error("Automatic repository-context naming requires a persistent session file");
      const { withCheckoutMetadata, withSessionRepositoryObservation } = await import("../foundation/lifecycle/index.js");
      return await withCheckoutMetadata(sessionId, "automatic session naming", () =>
        withSessionRepositoryObservation({ sessionId, sessionFile }, consume, { signal }));
    },
  });
  const unsubscribe = settings?.onChange(() => naming.settingsChanged()) ?? (() => {});
  let disposed = false;
  return { dispose() { if (disposed) return; disposed = true; naming.dispose(); unsubscribe(); } };
}
