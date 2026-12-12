import { CredentialSynchronizationError, type AgentSessionRuntime } from "@earendil-works/pi-coding-agent";
import { writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  createPiEngineAdapter,
  PI_SETTING_EFFECTS,
  PINNED_PI_DECLINED_COMMAND_NAMES,
  PINNED_PI_HIDDEN_COMMAND_NAMES,
  PINNED_PI_SETTINGS_CALLBACKS,
  PINNED_PI_WORKFLOW_COMMAND_NAMES,
  type PiSettingOwnerHandlers,
  type PiWorkflowHost,
  type PiWorkflowRequest,
} from "../../../../src/integrations/pi/engine/index.js";

class WorkflowSession {
  readonly sessionId = "workflow-session";
  model: unknown = { provider: "openai", id: "gpt-5", name: "GPT-5" };
  thinkingLevel: unknown = "medium";
  steeringMode: unknown = "all";
  followUpMode: unknown = "all";
  readonly agent = { transport: "sse" };
  isStreaming = false;
  readonly isIdle = true;
  isRetrying = false;
  isCompacting = false;
  messages: readonly unknown[] = [];
  readonly calls: string[] = [];
  reloadFails = false;
  setModelFails = false;
  lastSetModelOptions: unknown;
  leafId: string | undefined = "entry-2";
  exportFails = false;
  cycleResult: unknown = { model: { provider: "anthropic", id: "claude", name: "Claude" }, thinkingLevel: "high" };
  readonly sessionManager = {
    getCwd: () => "D:/work",
    getSessionDir: () => "D:/sessions",
    getSessionName: () => "Fixture",
    getLeafId: () => this.leafId,
    getEntries: () => [{ id: "entry-1", type: "message" }, { id: "entry-2", type: "message" }],
  };
  #listeners = new Set<(event: unknown) => void>();

  subscribe(listener: (event: unknown) => void): () => void { this.#listeners.add(listener); return () => this.#listeners.delete(listener); }
  async prompt(text: string): Promise<void> { this.calls.push(`prompt:${text}`); }
  async steer(text: string): Promise<void> { this.calls.push(`steer:${text}`); }
  async followUp(text: string): Promise<void> { this.calls.push(`followUp:${text}`); }
  async abort(): Promise<void> { this.calls.push("abort"); }
  abortRetry(): void { this.calls.push("abortRetry"); }
  abortCompaction(): void { this.calls.push("abortCompaction"); }
  async compact(instructions?: string): Promise<void> { this.calls.push(`compact:${instructions ?? ""}`); }
  async setModel(model: unknown, options?: unknown): Promise<void> {
    if (this.setModelFails) throw new Error("selection failed");
    this.model = model;
    this.lastSetModelOptions = options;
    this.calls.push("setModel");
  }
  setThinkingLevel(level: unknown): void { this.thinkingLevel = level; }
  setSteeringMode(mode: unknown): void { this.steeringMode = mode; }
  setFollowUpMode(mode: unknown): void { this.followUpMode = mode; }
  dispose(): void {}
  setScopedModels(models: readonly unknown[]): void { this.calls.push(`scoped:${models.length}`); }
  async cycleModel(): Promise<unknown> { return this.cycleResult; }
  cycleThinkingLevel(): string { this.thinkingLevel = "high"; return "high"; }
  getAvailableThinkingLevels(): string[] { return ["off", "low", "medium", "high"]; }
  async executeBash(command: string, _chunk: unknown, options: { excludeFromContext: boolean }): Promise<unknown> {
    this.calls.push(`bash:${command}:${options.excludeFromContext}`);
    return { output: "bash output", exitCode: 0, cancelled: false, truncated: false };
  }
  clearQueue(): unknown { return { steering: ["steer"], followUp: ["follow"] }; }
  readonly state = { systemPrompt: "System prompt", tools: [{ name: "read", description: "Read files", parameters: { type: "object" } }] };
  exportToJsonl(path?: string): string {
    if (this.exportFails) throw new Error("export exploded");
    if (path !== undefined) {
      writeFileSync(path, [
        JSON.stringify({ type: "session", version: 3, id: this.sessionId, timestamp: "2026-10-16T00:00:00.000Z", cwd: "D:/work" }),
        JSON.stringify({ type: "message", id: "entry-2", parentId: null }),
      ].join("\n") + "\n");
    }
    return path ?? "session.jsonl";
  }
  async exportToHtml(path?: string): Promise<string> {
    if (this.exportFails) throw new Error("export exploded");
    return path ?? "session.html";
  }
  getLastAssistantText(): string { return "last answer"; }
  setSessionName(name: string): void { this.calls.push(`name:${name}`); }
  getSessionStats(): unknown { return { sessionId: this.sessionId, totalMessages: 2 }; }
  getUserMessagesForForking(): readonly unknown[] { return [{ entryId: "entry-1", text: "First prompt" }]; }
  async navigateTree(id: string, options?: { summarize?: boolean; customInstructions?: string }): Promise<unknown> {
    this.calls.push(`tree:${id}:${options?.summarize === true ? "summary" : "plain"}:${options?.customInstructions ?? ""}`);
    this.messages = [{ role: "user", content: [{ type: "text", text: "Selected branch context" }], timestamp: 1 }];
    return { cancelled: false, editorText: "Selected branch prompt" };
  }
  async reload(): Promise<void> { if (this.reloadFails) throw new Error("reload exploded"); this.calls.push("reload"); }
}

class WorkflowRuntime {
  readonly session = new WorkflowSession();
  newCancelled = false;
  loginPrompt = false;
  loginSelect = false;
  loginManualCode = false;
  loginError: unknown;
  logoutError: unknown;
  modelRefreshError: unknown;
  modelRefreshResult: unknown = { aborted: false, errors: new Map() };
  modelRefreshModels: Array<{ provider: string; id: string; name: string }> | undefined;
  newFails = false;
  resumeFails = false;
  resumeMissingCwd = false;
  importMissingCwd = false;
  importFails = false;
  readonly calls: string[] = [];
  readonly settingsValues = new Map<string, unknown>([
    ["CompactionEnabled", true], ["ShowImages", true], ["ImageWidthCells", 40], ["ImageAutoResize", true],
    ["BlockImages", false], ["EnableSkillCommands", true], ["HideThinkingBlock", false],
    ["Notices", { cacheMisses: false, cacheWarming: false, compactionCosts: false, reasoningDrops: false }], ["CollapseChangelog", false],
    ["QuietStartup", false], ["ShowHardwareCursor", false], ["ClearOnShrink", true],
    ["ShowTerminalProgress", true], ["SteeringMode", "all"], ["FollowUpMode", "all"],
    ["Transport", "sse"], ["MermaidRenderingMode", "off"], ["DefaultProjectTrust", "ask"],
    ["SessionShareDestination", "auto"], ["DoubleEscapeAction", "fork"], ["TreeFilterMode", "default"], ["OutputPad", 0],
    ["TuiMode", "fullscreen"], ["FullscreenScrollbar", "auto"], ["HttpIdleTimeoutMs", 5000],
    ["EditorPaddingX", 0], ["AutocompleteMaxVisible", 8], ["Theme", "dark"],
    ["Warnings", { anthropicExtraUsage: true }],
  ]);
  readonly modelThinkingLevels = new Map<string, string>();
  readonly settingsManager = new Proxy<Record<string, unknown>>({}, {
    get: (_target, property) => {
      const name = String(property);
      if (name === "flush") return async () => {};
      if (name === "drainErrors") return () => [];
      if (name === "getAllModelThinkingLevels") return () => Object.fromEntries(this.modelThinkingLevels);
      if (name === "setModelThinkingLevel") return (provider: string, modelId: string, level: string) => { this.modelThinkingLevels.set(`${provider}/${modelId}`, level); };
      if (name === "removeModelThinkingLevel") return (provider: string, modelId: string) => { this.modelThinkingLevels.delete(`${provider}/${modelId}`); };
      if (name === "setDefaultModelAndProvider") return (provider: string, modelId: string) => {
        this.settingsValues.set("DefaultProvider", provider);
        this.settingsValues.set("DefaultModel", modelId);
      };
      if (name === "setNotice") return (key: string, shown: boolean) => {
        this.settingsValues.set("Notices", { ...(this.settingsValues.get("Notices") as object), [key]: shown });
      };
      if (name.startsWith("get")) return () => this.settingsValues.get(name.slice(3));
      if (name.startsWith("set")) return (value: unknown) => { this.settingsValues.set(name.slice(3), value); };
      return undefined;
    },
  });
  readonly providerAuthStatus = new Map<string, { configured: boolean; source?: "stored" | "runtime" | "environment"; label?: string }>([
    ["openai", { configured: true, source: "stored" }],
  ]);
  readonly credentialTypes = new Map<string, "oauth" | "api_key">([["openai", "oauth"]]);
  allModels = [{ provider: "openai", id: "gpt-5", name: "GPT-5" }];
  /** Radius bearer token; undefined leaves Radius unconfigured. */
  radiusToken: string | undefined;
  readonly modelRuntime = {
    getModel: (provider: string, id: string) => provider === "openai" && id === "missing" ? undefined : this.allModels.find(model => model.provider === provider && model.id === id),
    getAvailableSnapshot: () => this.allModels.filter(model => this.providerAuthStatus.get(model.provider)?.configured === true),
    getProviders: () => [{ id: "openai", name: "OpenAI", auth: { oauth: {}, apiKey: {} } }],
    getProviderAuthStatus: (providerId: string) => this.providerAuthStatus.get(providerId) ?? { configured: false },
    isUsingOAuth: (providerId: string) => this.credentialTypes.get(providerId) === "oauth",
    listCredentials: async () => [...this.credentialTypes].map(([providerId, type]) => ({ providerId, type })),
    getProvider: (providerId: string) => providerId === "openai" ? { id: providerId, name: "OpenAI Codex" }
      : providerId === "radius" && this.radiusToken !== undefined ? { id: providerId, name: "Radius" } : undefined,
    getAuth: async (providerId: string) => providerId === "radius" && this.radiusToken
      ? { auth: { headers: { Authorization: `Bearer ${this.radiusToken}` } } }
      : undefined,
    login: async (provider: string, type: "oauth" | "api_key", interaction: { prompt(input: unknown): Promise<string>; notify(event: unknown): void }) => {
      if (this.loginError) throw this.loginError;
      if (this.loginSelect) {
        interaction.notify({ type: "auth_url", url: "https://example.test/auth", instructions: "Continue in browser" });
        await interaction.prompt({
          type: "select",
          message: "Select OpenAI Codex login method:",
          options: [{ id: "browser", label: "Browser login" }, { id: "device", label: "Device code login" }],
        });
      } else if (this.loginManualCode) {
        await interaction.prompt({ type: "manual_code", message: "Paste the Anthropic authorization code" });
      } else if (this.loginPrompt) {
        await interaction.prompt({ type: "input", message: "API key", placeholder: "secret" });
      }
      this.providerAuthStatus.set(provider, { configured: true, source: "stored" });
      this.credentialTypes.set(provider, type);
      return { type };
    },
    logout: async (provider: string) => {
      if (this.logoutError) throw this.logoutError;
      this.providerAuthStatus.set(provider, { configured: false });
      this.credentialTypes.delete(provider);
    },
    refresh: async () => {
      if (this.modelRefreshError) throw this.modelRefreshError;
      if (this.modelRefreshModels) this.allModels = this.modelRefreshModels;
      return this.modelRefreshResult;
    },
  };
  readonly resourceLoader = {
    getSkills: () => ({ skills: [{ name: "review", description: "Review code" }], diagnostics: [] }),
    getPrompts: () => ({ prompts: [{ name: "plan", description: "Plan work", argumentHint: "<goal>" }], diagnostics: [] }),
    getThemes: () => ({ themes: [{ name: "dark" }, { name: "light" }], diagnostics: [] }),
    getAgentsFiles: () => ({ agentsFiles: [] }),
    getSystemPromptSource: () => undefined,
    getAppendSystemPromptSources: () => [],
  };
  readonly services = { modelRuntime: this.modelRuntime, settingsManager: this.settingsManager, resourceLoader: this.resourceLoader, diagnostics: [] };
  readonly diagnostics = [];
  setRebindSession(): void {}
  async listSessions(): Promise<readonly unknown[]> { return [{ path: "D:/sessions/one.jsonl", id: "one", firstMessage: "First", messageCount: 2, modified: new Date(0) }]; }
  async newSession(): Promise<unknown> {
    this.calls.push("new");
    if (this.newFails) throw new Error("new exploded");
    return { cancelled: this.newCancelled };
  }
  async switchSession(path: string, options?: { cwdOverride?: string }): Promise<unknown> {
    this.calls.push(`resume:${path}${options?.cwdOverride ? `:${options.cwdOverride}` : ""}`);
    if (this.resumeFails) throw new Error("resume exploded");
    if (this.resumeMissingCwd && options?.cwdOverride === undefined) {
      throw Object.assign(new Error("missing cwd"), {
        issue: { sessionCwd: "D:/missing", fallbackCwd: "D:/work" },
      });
    }
    return { cancelled: false };
  }
  async fork(id: string): Promise<unknown> { this.calls.push(`fork:${id}`); return { cancelled: false }; }
  async importFromJsonl(path: string, cwdOverride?: string): Promise<unknown> {
    this.calls.push(`import:${path}${cwdOverride ? `:${cwdOverride}` : ""}`);
    if (this.importMissingCwd && cwdOverride === undefined) {
      throw Object.assign(new Error("missing cwd"), { issue: { sessionCwd: "D:/missing", fallbackCwd: "D:/work" } });
    }
    if (this.importFails) throw new Error("import exploded");
    return { cancelled: false };
  }
  async dispose(): Promise<void> { this.calls.push("dispose"); }
}

function host(overrides: Partial<PiWorkflowHost> = {}): PiWorkflowHost {
  return {
    copyText: async () => {},
    runCommand: async (_command, arguments_) => arguments_[0] === "gist"
      ? { stdout: "https://gist.github.com/user/abc123\n", stderr: "" }
      : { stdout: "logged in", stderr: "" },
    readChangelog: async () => "# Changelog",
    ...overrides,
  };
}

async function fixture(workflowHost = host(), configure?: (runtime: WorkflowRuntime) => void, bindAllSettings = true) {
  const runtime = new WorkflowRuntime();
  configure?.(runtime);
  const adapter = await createPiEngineAdapter({
    sessionId: "owned-test",
    cwd: "D:/work",
    agentDir: join(tmpdir(), "a1-workflow-fixture"),
    createRuntime: async () => runtime as unknown as AgentSessionRuntime,
    workflowHost,
    settingsProductMode: "comparison",
  });
  if (bindAllSettings) {
    for (const owner of ["agent", "shell", "terminal", "startup", "shutdown", "installation"] as const) {
      const handlers = Object.fromEntries(Object.entries(PI_SETTING_EFFECTS)
        .filter(([, definition]) => definition.owner === owner)
        .map(([key]) => [key, { apply(value: unknown) { runtime.session.calls.push(`setting:${key}:${String(value)}`); } }])) as PiSettingOwnerHandlers;
      adapter.settings.bindOwner(owner, handlers);
    }
  }
  return { runtime, adapter };
}

const argumentsByCommand: Partial<Record<typeof PINNED_PI_WORKFLOW_COMMAND_NAMES[number], string>> = {
  model: "openai/gpt-5", export: "session.html", import: "session.jsonl", name: "Named session",
  compact: "Keep decisions", login: "oauth:openai", resume: "D:/sessions/one.jsonl",
};

const selectionByCommand: Partial<Record<typeof PINNED_PI_WORKFLOW_COMMAND_NAMES[number], string>> = {
  settings: "onAutoCompactChange", "scoped-models": "openai/gpt-5", fork: "entry-1", tree: "entry-1", thinking: "high",
  trust: "trust", logout: "openai",
};

describe("pinned Pi command and input workflows", () => {
  it("uses the owned clipboard fence for workflow and tree copying without falsely acknowledging terminal submission", async () => {
    const copyText = vi.fn(async () => {});
    const { adapter } = await fixture(host({ copyText }));
    const writer = vi.fn(async () => false);
    const unbind = adapter.extensions.bindClipboardWriter(writer);
    try {
      await expect(adapter.executeWorkflow({ command: "copy", argument: "" })).resolves.toMatchObject({ outcome: "completed", message: "Submitted last agent message to clipboard" });
      expect(writer).toHaveBeenCalledWith("last answer");
      await expect(adapter.workflows.copyWorkflowText("selected tree text")).resolves.toBe(false);
      expect(copyText).not.toHaveBeenCalled();
      unbind();
      await expect(adapter.executeWorkflow({ command: "copy", argument: "" })).resolves.toMatchObject({ outcome: "completed", message: "Copied last agent message to clipboard" });
      expect(copyText).toHaveBeenCalledWith("last answer");
    } finally { unbind(); await adapter.dispose(); }
  });

  it("matches the independently recorded upstream command, hidden-route, and settings manifests", async () => {
    const evidence = JSON.parse(await readFile("config/baselines/pinned-pi-command-workflow-outcomes.json", "utf8"));
    const commandMap = JSON.parse(await readFile("node_modules/@earendil-works/pi-coding-agent/dist/core/slash-commands.js.map", "utf8"));
    const commandSource = String(commandMap.sourcesContent[0]);
    const manifestSource = commandSource.slice(commandSource.indexOf("BUILTIN_SLASH_COMMANDS"), commandSource.indexOf("];", commandSource.indexOf("BUILTIN_SLASH_COMMANDS")));
    const upstreamNames = [...manifestSource.matchAll(/name:\s*"([^"]+)"/g)].map(match => match[1]);
    const interactiveMap = JSON.parse(await readFile("node_modules/@earendil-works/pi-coding-agent/dist/modes/interactive/interactive-mode.js.map", "utf8"));
    const interactiveSource = String(interactiveMap.sourcesContent[0]);

    // Invariant: every advertised engine command is either presented by A1 or named as declined, so a
    // route upstream adds still fails this gate until it is classified rather than silently absorbed.
    const declined: readonly string[] = PINNED_PI_DECLINED_COMMAND_NAMES;
    const presentedUpstreamNames = upstreamNames.filter(name => !declined.includes(name!));
    expect(upstreamNames.filter(name => declined.includes(name!))).toEqual(declined);
    expect(presentedUpstreamNames).toEqual(PINNED_PI_WORKFLOW_COMMAND_NAMES);
    expect(evidence.advertised.map((entry: { name: string }) => entry.name)).toEqual(presentedUpstreamNames);
    expect(evidence.hidden).toEqual(PINNED_PI_HIDDEN_COMMAND_NAMES);
    expect(evidence.settingsCallbacks).toEqual(PINNED_PI_SETTINGS_CALLBACKS);
    for (const name of [...upstreamNames, ...PINNED_PI_HIDDEN_COMMAND_NAMES]) {
      expect(interactiveSource, `upstream route /${name}`).toContain(`text === "/${name}"`);
    }
  });

  it("keeps full changelog reads on demand and bounds startup notices to unseen releases", async () => {
    const readChangelog = vi.fn(async (_since?: string) => "## 0.84.2\nNew release fixture");
    const fresh = await fixture(host({ readChangelog }));
    expect(readChangelog).not.toHaveBeenCalled();
    expect(fresh.adapter.view().diagnostics.some(item => item.code.startsWith("changelog-"))).toBe(false);
    await fresh.adapter.executeWorkflow({ command: "changelog", argument: "" });
    expect(readChangelog).toHaveBeenCalledWith();
    await fresh.adapter.dispose();

    readChangelog.mockClear();
    const update = await fixture(host({ readChangelog }), runtime => runtime.settingsValues.set("LastChangelogVersion", "0.84.1"));
    // Invariant: startup announces nothing by itself; the engine host asks once per process.
    expect(readChangelog).not.toHaveBeenCalled();
    await update.adapter.announcements.startupChangelog();
    expect(readChangelog).toHaveBeenCalledWith("0.84.1");
    expect(update.adapter.view().diagnostics).toContainEqual(expect.objectContaining({ code: "changelog-expanded", message: "## 0.84.2\nNew release fixture" }));
    await update.adapter.dispose();

    readChangelog.mockClear();
    const resumed = await fixture(host({ readChangelog }), runtime => {
      runtime.settingsValues.set("LastChangelogVersion", "0.84.1");
      Object.defineProperty(runtime.session, "messages", { value: [{ role: "user", content: "resumed fixture", timestamp: 1 }] });
    });
    await resumed.adapter.announcements.startupChangelog();
    expect(readChangelog).not.toHaveBeenCalled();
    await resumed.adapter.dispose();
  });

  it("routes every advertised and hidden command to a successful operation or selector continuation", async () => {
    const { adapter } = await fixture();
    for (const command of PINNED_PI_WORKFLOW_COMMAND_NAMES) {
      const request: PiWorkflowRequest = {
        command,
        argument: argumentsByCommand[command] ?? "",
        ...(command === "import" ? { confirmed: true } : {}),
        ...(selectionByCommand[command] ? { selection: selectionByCommand[command] } : {}),
      };
      const result = await adapter.executeWorkflow(request);
      expect(result.outcome, `${command}: ${result.message}`).toBe("completed");
    }
    // Invariant: /quit disposes the first adapter, so hidden routes use a fresh running runtime.
    const hidden = await fixture();
    for (const command of PINNED_PI_HIDDEN_COMMAND_NAMES) {
      await expect(hidden.adapter.executeWorkflow({ command, argument: "" })).resolves.toMatchObject({ command, outcome: "completed" });
    }
  });

  it("returns source-structured session information instead of a raw JSON detail fallback", async () => {
    const { adapter } = await fixture();
    const result = await adapter.executeWorkflow({ command: "session", argument: "" });
    expect(result).toMatchObject({
      command: "session",
      outcome: "completed",
      message: "Session Info",
      presentation: {
        kind: "session-info",
        sessionName: "Fixture",
        stats: {
          sessionId: "workflow-session",
          totalMessages: 2,
          userMessages: 0,
          assistantMessages: 0,
          toolCalls: 0,
          toolResults: 0,
        },
        cacheWaste: { missedTokens: 0, missedCost: 0, missCount: 0 },
      },
    });
    expect(result.detail).toBeUndefined();
    await adapter.dispose();
  });

  it("keeps the selector-only model values out of the neutral settings snapshot", async () => {
    const { adapter, runtime } = await fixture();
    const snapshot = adapter.settings.snapshot();
    expect(snapshot).not.toHaveProperty("currentModel");
    expect(snapshot).not.toHaveProperty("availableDefaultModels");
    expect(snapshot.availableThemes.length).toBeGreaterThan(0);
    const models = adapter.presentationSource().pinnedSettingsModels();
    expect(Object.keys(models).sort()).toEqual(["availableDefaultModels", "currentModel"]);
    expect(models.availableDefaultModels.length).toBeGreaterThan(0);
    expect(await adapter.presentationSource().applyPinnedSettingValue("onImageWidthCellsChange", 96)).toMatchObject({ outcome: "completed" });
    expect(runtime.settingsValues.get("ImageWidthCells")).toBe(96);
    await adapter.dispose();
  });

  it("opens every selector, completes every pinned settings callback, and preserves cancellation", async () => {
    const { adapter, runtime } = await fixture();
    expect(adapter.settings.snapshot().availableThemes.length).toBeGreaterThan(0);
    expect(adapter.presentationSource().pinnedModelSelectorContext().modelRuntime).toBeDefined();
    expect(adapter.catalog.pinnedScopedModelsContext().models.length).toBeGreaterThan(0);
    expect(adapter.catalog.pinnedForkOptions().length).toBeGreaterThan(0);
    expect(adapter.presentationSource().pinnedTreeSelectorContext().tree).toBeInstanceOf(Array);
    expect(adapter.catalog.pinnedProjectTrustContext().trustOptions.length).toBeGreaterThan(0);
    expect(adapter.catalog.pinnedLoginOptions().length).toBeGreaterThan(0);
    expect((await adapter.catalog.pinnedLogoutOptions()).length).toBeGreaterThan(0);
    expect(adapter.presentationSource().pinnedSessionSelectorContext().loadCurrentSessions).toBeTypeOf("function");
    for (const command of ["settings", "model", "scoped-models", "fork", "tree", "trust", "login", "logout", "resume"] as const) {
      await expect(adapter.executeWorkflow({ command, argument: "" })).resolves.toMatchObject({
        outcome: "failed",
        message: expect.stringContaining("owned"),
      });
    }
    for (const callback of PINNED_PI_SETTINGS_CALLBACKS) {
      const result = await adapter.executeWorkflow({ command: "settings", argument: "", selection: callback });
      expect(result.outcome, `${callback}: ${result.message}`).toBe(callback === "onCancel" ? "cancelled" : "completed");
    }
    expect(await adapter.presentationSource().applyPinnedSettingValue("onImageWidthCellsChange", 120)).toMatchObject({ outcome: "completed" });
    expect(runtime.settingsValues.get("ImageWidthCells")).toBe(120);
    expect(await adapter.presentationSource().applyPinnedSettingValue("onEditorPaddingXChange", 3)).toMatchObject({ outcome: "completed" });
    expect(runtime.settingsValues.get("EditorPaddingX")).toBe(3);
    expect(await adapter.presentationSource().applyPinnedSettingValue("onWarningsChange", { anthropicExtraUsage: false })).toMatchObject({ outcome: "completed" });
    expect(runtime.settingsValues.get("Warnings")).toEqual({ anthropicExtraUsage: false });
    await expect(adapter.executeWorkflow({ command: "import", argument: "session.jsonl" })).resolves.toMatchObject({ outcome: "requires-confirmation" });
    await expect(adapter.executeWorkflow({ command: "import", argument: "session.jsonl", confirmed: false })).resolves.toMatchObject({ outcome: "cancelled" });
    runtime.newCancelled = true;
    await expect(adapter.executeWorkflow({ command: "new", argument: "" })).resolves.toMatchObject({ outcome: "cancelled" });

    runtime.resumeMissingCwd = true;
    await expect(adapter.executeWorkflow({ command: "resume", argument: "D:/sessions/missing.jsonl" })).resolves.toMatchObject({
      outcome: "requires-selection",
      message: "Session cwd does not exist: D:/missing",
      cwdRecovery: { fallbackCwd: "D:/work" },
      options: [
        { id: "continue", label: "Continue in D:/work (asks again next time)" },
        { id: "fork", label: "Fork into D:/work (new session ID, original kept)" },
        { id: "cancel", label: "Cancel" },
      ],
    });
    await expect(adapter.executeWorkflow({ command: "resume", argument: "D:/sessions/missing.jsonl", cwdRecoveryChoice: "cancel" })).resolves.toMatchObject({ outcome: "cancelled" });
    await expect(adapter.executeWorkflow({ command: "resume", argument: "D:/sessions/missing.jsonl", cwdRecoveryChoice: "continue" })).resolves.toMatchObject({ outcome: "completed", message: "Resumed session in D:/work" });
    expect(runtime.calls).toContain("resume:D:/sessions/missing.jsonl:D:/work");

    const editorBeforeTreeNavigation = adapter.view().editor;
    await expect(adapter.executeWorkflow({
      command: "tree",
      argument: "",
      selection: "entry-1",
      treeSummary: { summarize: true, customInstructions: "Preserve decisions" },
    })).resolves.toMatchObject({ outcome: "completed", message: "Navigated to selected point", detail: "Selected branch prompt" });
    expect(runtime.session.calls).toContain("tree:entry-1:summary:Preserve decisions");
    expect(JSON.stringify(adapter.view().transcript)).toContain("Selected branch context");
    expect(adapter.view().editor).toEqual({
      ...editorBeforeTreeNavigation,
      text: "Selected branch prompt",
      selection: null,
      cursorOffset: "Selected branch prompt".length,
    });
  });

  it("applies active agent and dynamic command settings through production owners", async () => {
    const { runtime, adapter } = await fixture(host(), undefined, false);
    const port = adapter.settingsPort();
    expect(port).not.toBeNull();
    await expect(port!.writeSetting("autoResizeImages", false)).resolves.toMatchObject({ status: "applied", effectiveValue: false });
    await expect(port!.writeSetting("blockImages", true)).resolves.toMatchObject({ status: "applied", effectiveValue: true });
    await expect(port!.writeSetting("steeringMode", "one-at-a-time")).resolves.toMatchObject({ status: "applied", effectiveValue: "one-at-a-time" });
    await expect(port!.writeSetting("followUpMode", "one-at-a-time")).resolves.toMatchObject({ status: "applied", effectiveValue: "one-at-a-time" });
    await expect(port!.writeSetting("transport", "websocket")).resolves.toMatchObject({ status: "applied", effectiveValue: "websocket" });
    runtime.allModels = [...runtime.allModels, { provider: "openai", id: "gpt-6", name: "GPT-6" }];
    const modelBeforeDefaultChange = runtime.session.model;
    const thinkingBeforeDefaultChange = runtime.session.thinkingLevel;
    const modelCallsBeforeDefaultChange = runtime.session.calls.filter(call => call === "setModel").length;
    await expect(port!.writeSetting("defaultModel", "openai/gpt-6")).resolves.toMatchObject({
      status: "deferred", application: "next-session", storedValue: "openai/gpt-6",
    });
    expect(runtime.settingsValues.get("DefaultProvider")).toBe("openai");
    expect(runtime.settingsValues.get("DefaultModel")).toBe("gpt-6");
    expect(runtime.session.model).toBe(modelBeforeDefaultChange);
    expect(runtime.session.thinkingLevel).toBe(thinkingBeforeDefaultChange);
    expect(runtime.session.calls.filter(call => call === "setModel")).toHaveLength(modelCallsBeforeDefaultChange);
    await expect(port!.writeSetting("modelThinkingLevels", { "openai/gpt-5": "high" })).resolves.toMatchObject({ status: "applied", effectiveValue: { "openai/gpt-5": "high" } });
    await expect(port!.writeSetting("httpIdleTimeoutMs", 0)).resolves.toMatchObject({ status: "applied", effectiveValue: 0 });
    await expect(port!.writeSetting("notices", { cacheMisses: true })).resolves.toMatchObject({ status: "applied", effectiveValue: expect.objectContaining({ cacheMisses: true }) });
    await expect(adapter.presentationSource().applyPinnedSettingValue("onNoticeChange", ["cacheWarming", true])).resolves.toMatchObject({ outcome: "completed" });
    await expect(adapter.presentationSource().applyPinnedSettingValue("onNoticeChange", ["unknown", true])).resolves.toMatchObject({ outcome: "failed" });
    await expect(port!.writeSetting("warnings", { anthropicExtraUsage: false })).resolves.toMatchObject({ status: "applied" });
    expect(runtime.settingsValues.get("ImageAutoResize")).toBe(false);
    expect(runtime.settingsValues.get("BlockImages")).toBe(true);
    expect(runtime.session.steeringMode).toBe("one-at-a-time");
    expect(runtime.session.followUpMode).toBe("one-at-a-time");
    expect(runtime.session.agent.transport).toBe("websocket");
    expect(runtime.session.thinkingLevel).toBe("high");
    expect(runtime.settingsValues.get("HttpIdleTimeoutMs")).toBe(0);
    expect(runtime.settingsValues.get("Notices")).toEqual({ cacheMisses: true, cacheWarming: true, compactionCosts: false, reasoningDrops: false });
    expect(runtime.settingsValues.get("Warnings")).toEqual({ anthropicExtraUsage: false });

    expect(adapter.workflows.workflowAutocompleteCommands().some(command => command.name === "skill:review")).toBe(true);
    await expect(port!.writeSetting("enableSkillCommands", false)).resolves.toMatchObject({ status: "applied" });
    expect(adapter.workflows.workflowAutocompleteCommands().some(command => command.name === "skill:review")).toBe(false);
    expect(adapter.workflows.workflowAutocompleteCommands().some(command => command.name === "plan")).toBe(true);

    await port!.writeSetting("doubleEscapeAction", "none");
    await port!.writeSetting("treeFilterMode", "all");
    expect(adapter.settings.snapshot().doubleEscapeAction).toBe("none");
    expect(adapter.presentationSource().pinnedTreeSelectorContext().filterMode).toBe("all");
  });

  it("covers resource autocomplete, bash context modes, model controls, queue restoration, and contained failures", async () => {
    const { adapter, runtime } = await fixture(host({ copyText: async () => { throw new Error("clipboard denied"); } }));
    expect(adapter.workflows.workflowAutocompleteCommands()).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "model", source: "builtin", argumentOptions: expect.any(Array) }),
      expect.objectContaining({ name: "login", source: "builtin", argumentOptions: expect.any(Array) }),
      { name: "plan", description: "Plan work", argumentHint: "<goal>", source: "prompt" },
      { name: "skill:review", description: "Review code", source: "skill" },
    ]));
    await expect(adapter.workflows.executeBashWorkflow("pwd", false)).resolves.toMatchObject({ output: "bash output", excludeFromContext: false });
    await expect(adapter.workflows.executeBashWorkflow("pwd", true)).resolves.toMatchObject({ excludeFromContext: true });
    await expect(adapter.workflows.cycleModelWorkflow("forward")).resolves.toMatchObject({ outcome: "completed", message: "Switched to Claude" });
    runtime.session.cycleResult = undefined;
    await expect(adapter.workflows.cycleModelWorkflow("forward")).resolves.toMatchObject({ outcome: "completed", message: "Only one model available" });
    expect(adapter.clearQueuedWorkflows()).toEqual(["steer", "follow"]);
    await expect(adapter.executeWorkflow({ command: "copy", argument: "" })).resolves.toMatchObject({ outcome: "failed", message: "clipboard denied" });
    runtime.session.reloadFails = true;
    await expect(adapter.executeWorkflow({ command: "reload", argument: "" })).resolves.toMatchObject({ outcome: "failed", message: "Reload failed: reload exploded" });
    await expect(adapter.executeWorkflow({ command: "model", argument: "openai/missing" })).resolves.toMatchObject({
      outcome: "requires-selection",
      detail: "openai/missing",
      messages: [{ kind: "status", message: "Refreshing model catalogs…" }],
    });
  });

  it("matches cached and command-owned refreshed model selection outcomes", async () => {
    const { adapter, runtime } = await fixture();
    await expect(adapter.executeWorkflow({ command: "model", argument: "gpt-5" })).resolves.toMatchObject({
      outcome: "completed", message: "Model: gpt-5",
    });

    runtime.modelRefreshModels = [{ provider: "openai", id: "gpt-5.5", name: "GPT-5.5" }];
    await expect(adapter.executeWorkflow({ command: "model", argument: "openai/gpt-5.5" })).resolves.toMatchObject({
      outcome: "completed",
      message: "Model: gpt-5.5",
      messages: [
        { kind: "status", message: "Refreshing model catalogs…" },
        { kind: "status", message: "Model: gpt-5.5" },
      ],
    });

    runtime.modelRefreshModels = undefined;
    runtime.modelRefreshResult = { aborted: false, errors: new Map([["openai", new Error("offline")]]) };
    await expect(adapter.executeWorkflow({ command: "model", argument: "openai/missing" })).resolves.toMatchObject({
      outcome: "requires-selection",
      detail: "openai/missing",
      messages: [
        { kind: "status", message: "Refreshing model catalogs…" },
        { kind: "warning", message: "Could not refresh openai; searching cached models." },
      ],
    });
    await adapter.dispose();
  });

  it("lets quit finish disposal while silently cancelling another admitted workflow", async () => {
    let finishRead!: (text: string) => void;
    const read = new Promise<string>(resolve => { finishRead = resolve; });
    const { adapter, runtime } = await fixture(host({ readChangelog: () => read }));
    let finishDispose!: () => void;
    const disposing = new Promise<void>(resolve => { finishDispose = resolve; });
    vi.spyOn(runtime, "dispose").mockImplementation(() => disposing);
    const other = adapter.executeWorkflow({ command: "changelog", argument: "" });
    let quitSettled = false;
    const quit = adapter.executeWorkflow({ command: "quit", argument: "" }).then(result => {
      quitSettled = true;
      return result;
    });
    try {
      await expect(other).resolves.toMatchObject({ outcome: "cancelled", message: "", messageKind: "silent" });
      expect(quitSettled).toBe(false);
      expect(adapter.view().lifecycle).toBe("stopping");
      expect(adapter.deliveryDiagnostics().pendingCommands).toBe(1);
      finishDispose();
      await expect(quit).resolves.toMatchObject({ outcome: "completed", message: "Shutdown complete" });
      expect(adapter.view().lifecycle).toBe("stopped");
      expect(adapter.deliveryDiagnostics().pendingCommands).toBe(0);
    } finally {
      finishRead("late changelog"); finishDispose();
      await quit;
    }
  });

  it("publishes model refresh progress before completion and discards late results after disposal", async () => {
    const { adapter, runtime } = await fixture();
    let finish!: (value: unknown) => void;
    runtime.modelRefreshResult = new Promise(resolve => { finish = resolve; });
    runtime.modelRefreshModels = [{ provider: "openai", id: "gpt-6", name: "GPT-6" }];
    const published: unknown[] = [];
    adapter.workflows.setWorkflowInteractionHost({ prompt: async () => null, notify() {}, publish: message => published.push(message) });
    const pending = adapter.executeWorkflow({ command: "model", argument: "openai/gpt-6" });
    expect(published).toEqual([{ kind: "status", message: "Refreshing model catalogs…" }]);
    await adapter.dispose();
    finish({ aborted: false, errors: new Map([["openai", new Error("late warning")]]) });
    await expect(pending).resolves.toMatchObject({ outcome: "cancelled", messageKind: "silent" });
    expect(published).toEqual([{ kind: "status", message: "Refreshing model catalogs…" }]);
    expect(runtime.session.calls).not.toContain("setModel");
  });

  it("retains buffered refresh messages when subsequent model selection fails", async () => {
    const { adapter, runtime } = await fixture();
    runtime.modelRefreshModels = [{ provider: "openai", id: "gpt-6", name: "GPT-6" }];
    runtime.session.setModelFails = true;
    await expect(adapter.executeWorkflow({ command: "model", argument: "openai/gpt-6" })).resolves.toMatchObject({
      outcome: "failed", message: "selection failed", messages: [
        { kind: "status", message: "Refreshing model catalogs…" },
        { kind: "error", message: "selection failed" },
      ],
    });
    await adapter.dispose();
  });

  it("preserves authoritative provider authentication status beside available models", async () => {
    const { adapter, runtime } = await fixture();
    expect(runtime.modelRuntime.getAvailableSnapshot()).toEqual([
      { provider: "openai", id: "gpt-5", name: "GPT-5" },
    ]);
    expect(adapter.catalog.pinnedLoginOptions("oauth")).toEqual([{
      id: "oauth:openai",
      providerId: "openai",
      label: "OpenAI",
      description: "Account / OAuth",
      authType: "oauth",
      status: { type: "oauth", source: "stored" },
    }]);
    await expect(adapter.catalog.pinnedLogoutOptions()).resolves.toEqual([{
      id: "oauth:openai",
      providerId: "openai",
      label: "OpenAI Codex",
      description: "oauth",
      authType: "oauth",
      status: { type: "oauth", source: "stored credential" },
    }]);

    runtime.providerAuthStatus.set("openai", { configured: false });
    runtime.credentialTypes.delete("openai");
    expect(runtime.modelRuntime.getAvailableSnapshot()).toEqual([]);
    expect(adapter.catalog.pinnedLoginOptions("oauth")).toEqual([{
      id: "oauth:openai",
      providerId: "openai",
      label: "OpenAI",
      description: "Account / OAuth",
      authType: "oauth",
    }]);
    await expect(adapter.catalog.pinnedLogoutOptions()).resolves.toEqual([]);
    await adapter.dispose();
  });

  it("keeps provider status, credential ownership, and model availability aligned across auth states", async () => {
    const { adapter, runtime } = await fixture();
    const states = [
      {
        name: "empty",
        status: { configured: false } as const,
        credentialType: undefined,
        expectedStatus: undefined,
        expectedModels: 0,
        expectedLogout: 0,
      },
      {
        name: "stored OAuth",
        status: { configured: true, source: "stored" as const },
        credentialType: "oauth" as const,
        expectedStatus: { type: "oauth", source: "stored" },
        expectedModels: 1,
        expectedLogout: 1,
      },
      {
        name: "stored API key",
        status: { configured: true, source: "stored" as const },
        credentialType: "api_key" as const,
        expectedStatus: { type: "api_key", source: "stored" },
        expectedModels: 1,
        expectedLogout: 1,
      },
      {
        name: "environment",
        status: { configured: true, source: "environment" as const, label: "OPENAI_API_KEY" },
        credentialType: undefined,
        expectedStatus: { type: "api_key", source: "OPENAI_API_KEY" },
        expectedModels: 1,
        expectedLogout: 0,
      },
      {
        name: "expired without refresh",
        status: { configured: false } as const,
        credentialType: undefined,
        expectedStatus: undefined,
        expectedModels: 0,
        expectedLogout: 0,
      },
    ];

    for (const state of states) {
      runtime.providerAuthStatus.set("openai", state.status);
      if (state.credentialType === undefined) runtime.credentialTypes.delete("openai");
      else runtime.credentialTypes.set("openai", state.credentialType);
      const option = adapter.catalog.pinnedLoginOptions("oauth")[0];
      expect(option?.status, state.name).toEqual(state.expectedStatus);
      expect(runtime.modelRuntime.getAvailableSnapshot(), state.name).toHaveLength(state.expectedModels);
      await expect(adapter.catalog.pinnedLogoutOptions(), state.name).resolves.toHaveLength(state.expectedLogout);
    }
    await adapter.dispose();
  });

  it("drops a stale selected model when an empty profile starts", async () => {
    const { adapter } = await fixture(host(), runtime => {
      runtime.providerAuthStatus.set("openai", { configured: false });
      runtime.credentialTypes.delete("openai");
    });
    expect(adapter.view().activeModel).toBeNull();
    expect(adapter.view().status.footer?.availableProviderCount).toBe(0);
    expect(adapter.presentationSource().pinnedModelSelectorContext().currentModel).toBeUndefined();
    await adapter.dispose();
  });

  it("reconciles login and stored logout without a process restart", async () => {
    const { adapter, runtime } = await fixture();
    runtime.providerAuthStatus.set("openai", { configured: false });
    runtime.credentialTypes.delete("openai");
    expect(runtime.modelRuntime.getAvailableSnapshot()).toEqual([]);

    await expect(adapter.executeWorkflow({ command: "login", argument: "", selection: "oauth:openai" })).resolves.toMatchObject({ outcome: "completed" });
    expect(adapter.catalog.pinnedLoginOptions("oauth")[0]?.status).toEqual({ type: "oauth", source: "stored" });
    expect(runtime.modelRuntime.getAvailableSnapshot()).toHaveLength(1);
    expect(adapter.view().activeModel).toMatchObject({ providerId: "openai", modelId: "gpt-5" });
    expect(adapter.view().status.footer?.availableProviderCount).toBe(1);
    expect(adapter.catalog.pinnedScopedModelsContext().models).toHaveLength(1);
    await expect(adapter.catalog.pinnedLogoutOptions()).resolves.toHaveLength(1);

    await expect(adapter.executeWorkflow({ command: "logout", argument: "", selection: "oauth:openai" })).resolves.toMatchObject({ outcome: "completed" });
    expect(adapter.catalog.pinnedLoginOptions("oauth")[0]?.status).toBeUndefined();
    expect(runtime.modelRuntime.getAvailableSnapshot()).toEqual([]);
    expect(adapter.view().activeModel).toBeNull();
    expect(adapter.view().status.footer?.availableProviderCount).toBe(0);
    expect(adapter.presentationSource().pinnedModelSelectorContext().currentModel).toBeUndefined();
    expect(adapter.catalog.pinnedScopedModelsContext().models).toEqual([]);
    await expect(adapter.catalog.pinnedLogoutOptions()).resolves.toEqual([]);
    await adapter.dispose();
  });

  it("preserves the provider-specific authentication-type level before login", async () => {
    const { adapter } = await fixture();
    expect(adapter.catalog.pinnedLoginMethodOptions("openai")).toEqual({
      title: "Select authentication method for OpenAI Codex:",
      options: [
        { id: "oauth:openai", label: "Sign in with an account", description: "Account / OAuth" },
        { id: "api_key:openai", label: "Sign in with an API key", description: "API key" },
      ],
    });
    await adapter.dispose();
  });

  it("maps public authentication prompts into owned nested states, success, and cancellation", async () => {
    const { adapter, runtime } = await fixture();
    runtime.loginPrompt = true;
    const prompts: string[] = [];
    adapter.workflows.setWorkflowInteractionHost({
      prompt: async request => { prompts.push(`${request.type}:${request.message}`); return "credential"; },
      notify() {},
    });
    await expect(adapter.executeWorkflow({ command: "login", argument: "api_key:openai" })).resolves.toMatchObject({ outcome: "completed" });
    expect(prompts).toEqual(["secret:API key"]);

    runtime.loginPrompt = false;
    runtime.loginSelect = true;
    const lifecycle: string[] = [];
    const notifications: unknown[] = [];
    adapter.workflows.setWorkflowInteractionHost({
      startLogin: request => lifecycle.push(`start:${request.providerName}:${request.authType}`),
      prompt: async request => {
        expect(request).toMatchObject({
          type: "select",
          message: "Select OpenAI Codex login method:",
          options: [{ id: "browser", label: "Browser login" }, { id: "device", label: "Device code login" }],
        });
        return "device";
      },
      notify: event => notifications.push(event),
      finishLogin: () => lifecycle.push("finish"),
    });
    await expect(adapter.executeWorkflow({ command: "login", argument: "oauth:openai" })).resolves.toMatchObject({
      outcome: "completed",
      message: expect.stringMatching(/^Logged in to OpenAI Codex\. Credentials saved to .+auth\.json$/),
    });
    expect(lifecycle).toEqual(["start:OpenAI Codex:oauth", "finish"]);
    expect(notifications).toEqual([{ type: "auth_url", url: "https://example.test/auth", instructions: "Continue in browser" }]);

    adapter.workflows.setWorkflowInteractionHost({ prompt: async () => null, notify() {} });
    runtime.loginSelect = false;
    runtime.loginPrompt = true;
    await expect(adapter.executeWorkflow({ command: "login", argument: "api_key:openai" })).resolves.toMatchObject({ outcome: "cancelled", messageKind: "silent" });
  });

  it("maps Anthropic copy-code login into the owned manual-code prompt", async () => {
    const { adapter, runtime } = await fixture();
    runtime.loginManualCode = true;
    adapter.workflows.setWorkflowInteractionHost({
      prompt: async request => {
        expect(request).toMatchObject({ type: "manual-code", message: "Paste the Anthropic authorization code" });
        return "copied-code";
      },
      notify() {},
    });

    await expect(adapter.executeWorkflow({ command: "login", argument: "oauth:openai" })).resolves.toMatchObject({ outcome: "completed" });
    await adapter.dispose();
  });

  it("reports authentication labels, model selection, partial failures, and delayed catalog warnings", async () => {
    const { adapter, runtime } = await fixture();
    runtime.providerAuthStatus.set("openai", { configured: false });
    runtime.credentialTypes.delete("openai");

    const apiKey = await adapter.executeWorkflow({ command: "login", argument: "api_key:openai" });
    expect(apiKey).toMatchObject({
      outcome: "completed",
      message: expect.stringMatching(/^Saved API key for OpenAI Codex\. Credentials saved to .+auth\.json$/),
      messages: [{ kind: "status", message: expect.stringMatching(/^Saved API key for OpenAI Codex\./) }],
    });

    runtime.session.model = { provider: "unknown", id: "unknown", api: "unknown" };
    runtime.allModels = [{ provider: "openai", id: "gpt-6.1-sol", name: "GPT-6.1 Terra" }];
    const selected = await adapter.executeWorkflow({ command: "login", argument: "oauth:openai" });
    expect(selected.message).toMatch(/^Logged in to OpenAI Codex\. Selected gpt-6\.1-sol\. Credentials saved to .+auth\.json$/);
    expect(runtime.session.calls).toContain("setModel");

    runtime.session.model = { provider: "unknown", id: "unknown", api: "unknown" };
    runtime.session.setModelFails = true;
    const selectionFailure = await adapter.executeWorkflow({ command: "login", argument: "oauth:openai" });
    expect(selectionFailure.messages).toEqual([
      { kind: "status", message: expect.stringMatching(/^Logged in to OpenAI Codex\. Credentials saved to .+auth\.json$/) },
      { kind: "error", message: "Logged in to OpenAI Codex, but selecting its default model failed: selection failed. Use /model to select a model." },
    ]);

    runtime.session.setModelFails = false;
    runtime.session.model = { provider: "unknown", id: "unknown", api: "unknown" };
    runtime.allModels = [];
    const unavailable = await adapter.executeWorkflow({ command: "login", argument: "oauth:openai" });
    expect(unavailable.messages).toEqual([
      { kind: "status", message: expect.stringMatching(/^Logged in to OpenAI Codex\. Credentials saved to .+auth\.json$/) },
      { kind: "error", message: "Logged in to OpenAI Codex, but no models are available for that provider. Use /model to select a model." },
    ]);

    const warnings: unknown[] = [];
    adapter.workflows.setWorkflowInteractionHost({
      prompt: async () => "credential",
      notify() {},
      publish: message => warnings.push(message),
    });
    runtime.modelRefreshResult = { aborted: true, errors: new Map() };
    await adapter.executeWorkflow({ command: "login", argument: "oauth:openai" });
    await vi.waitFor(() => expect(warnings).toContainEqual({
      kind: "warning",
      message: "Logged in to OpenAI Codex, but its model catalog refresh timed out; using cached models.",
    }));

    runtime.modelRefreshResult = { aborted: false, errors: new Map([["openai", new Error("catalog denied")]]) };
    await adapter.executeWorkflow({ command: "login", argument: "oauth:openai" });
    await vi.waitFor(() => expect(warnings).toContainEqual({
      kind: "warning",
      message: "Logged in to OpenAI Codex, but its model catalog could not be refreshed; using cached models.",
    }));

    runtime.modelRefreshError = new Error("refresh exploded");
    await adapter.executeWorkflow({ command: "login", argument: "oauth:openai" });
    await vi.waitFor(() => expect(warnings).toContainEqual({
      kind: "warning",
      message: "Logged in to OpenAI Codex, but its model catalog could not be refreshed: refresh exploded",
    }));
    await adapter.dispose();
  });

  it("suppresses delayed authentication warnings after the adapter lifecycle ends", async () => {
    const { adapter, runtime } = await fixture();
    let resolveRefresh: ((value: unknown) => void) | undefined;
    runtime.modelRefreshResult = new Promise(resolve => { resolveRefresh = resolve; });
    const published: unknown[] = [];
    adapter.workflows.setWorkflowInteractionHost({
      prompt: async () => "credential",
      notify() {},
      publish: message => published.push(message),
    });

    await adapter.executeWorkflow({ command: "login", argument: "oauth:openai" });
    await new Promise(resolve => setTimeout(resolve, 5));
    await adapter.dispose();
    resolveRefresh?.({ aborted: true, errors: new Map() });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(published).toEqual([]);
  });

  it("preserves contextual authentication synchronization and logout failures", async () => {
    const { adapter, runtime } = await fixture();
    runtime.loginError = new CredentialSynchronizationError("openai", "login", undefined, { cause: new Error("sync") });
    await expect(adapter.executeWorkflow({ command: "login", argument: "api_key:openai" })).resolves.toMatchObject({
      outcome: "failed",
      message: expect.stringMatching(/^Saved API key for OpenAI Codex, but local model state could not be synchronized:/),
    });

    runtime.loginError = new Error("credential rejected");
    await expect(adapter.executeWorkflow({ command: "login", argument: "api_key:openai" })).resolves.toMatchObject({
      outcome: "failed", message: "Failed to save API key for OpenAI Codex: credential rejected",
    });
    await expect(adapter.executeWorkflow({ command: "login", argument: "oauth:openai" })).resolves.toMatchObject({
      outcome: "failed", message: "Failed to login to OpenAI Codex: credential rejected",
    });

    runtime.loginError = undefined;
    runtime.logoutError = new Error("credential store denied");
    await expect(adapter.executeWorkflow({ command: "logout", argument: "", selection: "oauth:openai" })).resolves.toMatchObject({
      outcome: "failed", message: "Logout failed: credential store denied",
    });
    runtime.logoutError = new CredentialSynchronizationError("openai", "logout", undefined, { cause: new Error("sync") });
    await expect(adapter.executeWorkflow({ command: "logout", argument: "", selection: "oauth:openai" })).resolves.toMatchObject({
      outcome: "failed",
      message: expect.stringMatching(/^Credentials removed for OpenAI Codex, but local model state could not be synchronized:/),
    });
    await adapter.dispose();
  });

  it("keeps fatal new, resume, and import outcomes recoverable without false success", async () => {
    const { adapter, runtime } = await fixture();
    runtime.newFails = true;
    await expect(adapter.executeWorkflow({ command: "new", argument: "" })).resolves.toMatchObject({
      outcome: "failed", message: "Failed to create session: new exploded",
    });
    runtime.resumeFails = true;
    await expect(adapter.executeWorkflow({ command: "resume", argument: "session.jsonl" })).resolves.toMatchObject({
      outcome: "failed", message: "Failed to resume session: resume exploded",
    });
    runtime.importFails = true;
    await expect(adapter.executeWorkflow({ command: "import", argument: "session.jsonl", confirmed: true })).resolves.toMatchObject({
      outcome: "failed", message: "Failed to import session: import exploded",
    });
    expect(adapter.view().lifecycle).not.toBe("stopped");
    await adapter.dispose();
  });

  it("preserves import context and recovers a missing cwd without terminating the session", async () => {
    const { adapter, runtime } = await fixture();
    runtime.importMissingCwd = true;
    await expect(adapter.executeWorkflow({ command: "import", argument: "session.jsonl", confirmed: true })).resolves.toMatchObject({
      outcome: "requires-selection",
      message: "Session cwd does not exist: D:/missing",
      cwdRecovery: { fallbackCwd: "D:/work" },
      options: expect.arrayContaining([{ id: "fork", label: "Fork into D:/work (new session ID, original kept)" }]),
    });
    await expect(adapter.executeWorkflow({
      command: "import", argument: "session.jsonl", confirmed: true, cwdRecoveryChoice: "continue", cwdOverride: "D:/work",
    })).resolves.toMatchObject({ outcome: "completed", message: "Session imported from: session.jsonl" });
    expect(runtime.calls).toContain("import:session.jsonl:D:/work");

    runtime.importFails = true;
    await expect(adapter.executeWorkflow({
      command: "import", argument: "broken.jsonl", confirmed: true, cwdOverride: "D:/work",
    })).resolves.toMatchObject({ outcome: "failed", message: "Failed to import session: import exploded" });
    expect(adapter.view().lifecycle).not.toBe("stopped");
    await adapter.dispose();
  });

  it("matches share URLs, failures, and cancellation without leaking a late success", async () => {
    const originalViewer = process.env.PI_SHARE_VIEWER_URL;
    try {
      delete process.env.PI_SHARE_VIEWER_URL;
      let temporarySharePath: string | undefined;
      const standard = await fixture(host({ runCommand: async (_command, args) => {
        if (args[0] === "gist") {
          temporarySharePath = args.at(-1);
          return { stdout: "https://gist.github.com/user/abc123\n", stderr: "" };
        }
        return { stdout: "logged in", stderr: "" };
      } }));
      await expect(standard.adapter.executeWorkflow({ command: "share", argument: "" })).resolves.toMatchObject({
        outcome: "completed",
        message: "Share URL: https://pi.dev/session/#abc123",
        detail: "https://gist.github.com/user/abc123",
      });
      expect(temporarySharePath).toBeDefined();
      await expect(readFile(temporarySharePath!)).rejects.toThrow();
      await standard.adapter.dispose();

      process.env.PI_SHARE_VIEWER_URL = "https://viewer.example/session/";
      const overridden = await fixture();
      await expect(overridden.adapter.executeWorkflow({ command: "share", argument: "" })).resolves.toMatchObject({
        outcome: "completed", message: "Share URL: https://viewer.example/session/#abc123",
      });
      await overridden.adapter.dispose();

      const missing = await fixture(host({ runCommand: async () => { throw Object.assign(new Error("spawn gh ENOENT"), { code: "ENOENT" }); } }));
      await expect(missing.adapter.executeWorkflow({ command: "share", argument: "" })).resolves.toMatchObject({
        outcome: "failed", message: "GitHub CLI (gh) is not installed. Install it from https://cli.github.com/",
      });
      await missing.adapter.dispose();

      const unauthenticated = await fixture(host({ runCommand: async () => { throw Object.assign(new Error("not logged in"), { code: 1 }); } }));
      await expect(unauthenticated.adapter.executeWorkflow({ command: "share", argument: "" })).resolves.toMatchObject({
        outcome: "failed", message: "GitHub CLI is not logged in. Run 'gh auth login' first.",
      });
      await unauthenticated.adapter.dispose();

      const exportFailure = await fixture(host(), runtime => { runtime.session.exportFails = true; });
      await expect(exportFailure.adapter.executeWorkflow({ command: "share", argument: "" })).resolves.toMatchObject({
        outcome: "failed", message: "Failed to export session: export exploded",
      });
      await exportFailure.adapter.dispose();

      const gistFailure = await fixture(host({ runCommand: async (_command, args) => {
        if (args[0] === "gist") throw Object.assign(new Error("Command failed: gh gist create\ngist denied"), { code: 1, stderr: "gist denied\n" });
        return { stdout: "logged in", stderr: "" };
      } }));
      await expect(gistFailure.adapter.executeWorkflow({ command: "share", argument: "" })).resolves.toMatchObject({
        outcome: "failed", message: "Failed to create gist: gist denied",
      });
      await gistFailure.adapter.dispose();

      const malformed = await fixture(host({ runCommand: async (_command, args) => args[0] === "gist"
        ? { stdout: "", stderr: "" }
        : { stdout: "logged in", stderr: "" } }));
      await expect(malformed.adapter.executeWorkflow({ command: "share", argument: "" })).resolves.toMatchObject({
        outcome: "failed", message: "Failed to parse gist ID from gh output",
      });
      await malformed.adapter.dispose();

      const cancelled = await fixture();
      const controller = new AbortController();
      controller.abort();
      await expect(cancelled.adapter.executeWorkflow({ command: "share", argument: "", signal: controller.signal })).resolves.toMatchObject({
        outcome: "cancelled", message: "Share cancelled", messageKind: "status",
      });
      await cancelled.adapter.dispose();
    } finally {
      if (originalViewer === undefined) delete process.env.PI_SHARE_VIEWER_URL;
      else process.env.PI_SHARE_VIEWER_URL = originalViewer;
    }
  });

  it("routes share through the destination setting, Radius first under auto", async () => {
    const uploads: Array<{ url: string; authorization: string | null; body: string }> = [];
    const radiusFetch = (response: unknown, status = 200) => (async (input: string | URL | Request, init?: RequestInit) => {
      uploads.push({ url: String(input), authorization: new Headers(init?.headers).get("authorization"), body: String(init?.body) });
      return new Response(JSON.stringify(response), { status, statusText: status === 200 ? "OK" : "Forbidden" });
    }) as typeof fetch;
    const gistCommands: string[] = [];
    const recordingHost = (fetchImpl: typeof fetch) => host({
      fetch: fetchImpl,
      runCommand: async (_command, args) => {
        gistCommands.push(args.join(" "));
        return args[0] === "gist" ? { stdout: "https://gist.github.com/user/abc123\n", stderr: "" } : { stdout: "logged in", stderr: "" };
      },
    });
    const radius = await fixture(recordingHost(radiusFetch({ artifact: { canonical_url: "https://radius.pi.dev/a/xyz" } })), runtime => { runtime.radiusToken = "token-1"; });
    const progress: string[] = [];
    await expect(radius.adapter.executeWorkflow({ command: "share", argument: "", onProgress: message => progress.push(message) })).resolves.toMatchObject({
      outcome: "completed", message: "Share URL: https://radius.pi.dev/a/xyz",
    });
    expect(progress).toEqual(["Uploading to Radius…"]);
    expect(gistCommands).toEqual([]);
    expect(uploads).toHaveLength(1);
    expect(uploads[0]!.url).toBe("https://radius.pi.dev/v1/artifacts?visibility=organization&title=Pi+session");
    expect(uploads[0]!.authorization).toBe("Bearer token-1");
    const lines = uploads[0]!.body.trim().split("\n").map(line => JSON.parse(line) as Record<string, unknown>);
    expect(lines.at(-1)).toMatchObject({
      type: "custom", customType: "pi.share", parentId: "entry-2", timestamp: "2026-10-16T00:00:00.000Z",
      data: { systemPrompt: "System prompt", tools: [{ name: "read", description: "Read files", parameters: { type: "object" } }] },
    });
    await radius.adapter.dispose();

    const rejected = await fixture(recordingHost(radiusFetch({ error: "quota exceeded" }, 403)), runtime => { runtime.radiusToken = "token-1"; });
    await expect(rejected.adapter.executeWorkflow({ command: "share", argument: "" })).resolves.toMatchObject({
      outcome: "failed", message: "Failed to upload Radius artifact: quota exceeded",
    });
    expect(gistCommands).toEqual([]);
    await rejected.adapter.dispose();

    const forcedGist = await fixture(recordingHost(radiusFetch({})), runtime => {
      runtime.radiusToken = "token-1";
      runtime.settingsValues.set("SessionShareDestination", "gist");
    });
    await expect(forcedGist.adapter.executeWorkflow({ command: "share", argument: "" })).resolves.toMatchObject({
      outcome: "completed", detail: "https://gist.github.com/user/abc123",
    });
    expect(uploads).toHaveLength(2);
    await forcedGist.adapter.dispose();

    gistCommands.length = 0;
    const autoWithoutRadius = await fixture(recordingHost(radiusFetch({})));
    await expect(autoWithoutRadius.adapter.executeWorkflow({ command: "share", argument: "" })).resolves.toMatchObject({
      outcome: "completed", detail: "https://gist.github.com/user/abc123",
    });
    expect(gistCommands[0]).toBe("auth status");
    await autoWithoutRadius.adapter.dispose();

    const forcedRadius = await fixture(recordingHost(radiusFetch({})), runtime => { runtime.settingsValues.set("SessionShareDestination", "radius"); });
    await expect(forcedRadius.adapter.executeWorkflow({ command: "share", argument: "" })).resolves.toMatchObject({
      outcome: "failed", message: "Radius authentication is not configured. Run '/login radius' first.",
    });
    expect(uploads).toHaveLength(2);
    await forcedRadius.adapter.dispose();
  });

  it("uses status rather than error semantics for empty clone", async () => {
    const { adapter, runtime } = await fixture();
    runtime.session.leafId = undefined;
    await expect(adapter.executeWorkflow({ command: "clone", argument: "" })).resolves.toMatchObject({
      outcome: "completed", message: "Nothing to clone yet", messageKind: "status",
    });
    await adapter.dispose();
  });
});

describe("bare-A1 unified models route", () => {
  async function bareFixture(configure?: (runtime: WorkflowRuntime) => void) {
    const runtime = new WorkflowRuntime();
    configure?.(runtime);
    const adapter = await createPiEngineAdapter({
      sessionId: "owned-test",
      cwd: "D:/work",
      agentDir: join(tmpdir(), "a1-workflow-fixture"),
      createRuntime: async () => runtime as unknown as AgentSessionRuntime,
      workflowHost: host(),
      settingsProductMode: "bare",
    });
    return { runtime, adapter };
  }

  it("advertises the models built-in with model options and frees the replaced names for resources", async () => {
    const { adapter } = await bareFixture(runtime => {
      runtime.resourceLoader.getPrompts = () => ({ prompts: [{ name: "model", description: "A prompt named model", argumentHint: "<text>" }, { name: "models", description: "Shadowed", argumentHint: "<text>" }], diagnostics: [] });
    });
    const commands = adapter.workflows.workflowAutocompleteCommands();
    expect(commands).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "models", source: "builtin", argumentOptions: expect.any(Array) }),
      { name: "model", description: "A prompt named model", argumentHint: "<text>", source: "prompt" },
    ]));
    expect(commands.filter(command => command.name === "models")).toHaveLength(1);
    expect(commands.find(command => command.name === "scoped-models")).toBeUndefined();
    await adapter.dispose();
  });

  it("keeps direct thinking-level arguments available", async () => {
    const { adapter, runtime } = await bareFixture();
    await expect(adapter.executeWorkflow({ command: "thinking", argument: "high" })).resolves.toMatchObject({
      outcome: "completed", message: "Thinking level: high",
    });
    expect(runtime.session.thinkingLevel).toBe("high");
    await adapter.dispose();
  });

  it("separates the authenticated catalog, active model, explicit session scope, and persisted scope", async () => {
    const { adapter, runtime } = await bareFixture(runtime => {
      runtime.allModels = [
        { provider: "openai", id: "gpt-5", name: "GPT-5" },
        { provider: "openai", id: "gpt-5-mini", name: "GPT-5 Mini" },
        { provider: "anthropic", id: "claude", name: "Claude" },
      ];
    });
    expect(adapter.catalog.modelsContext()).toEqual({
      models: [{ provider: "openai", id: "gpt-5", name: "GPT-5" }, { provider: "openai", id: "gpt-5-mini", name: "GPT-5 Mini" }],
      activeModelId: "openai/gpt-5",
      sessionScopeIds: [],
      persistedScopeIds: [],
    });
    runtime.settingsValues.set("EnabledModels", ["openai/gpt-5-mini:high", "anthropic/*", "missing/pattern", "openai/gpt-5"]);
    // Invariant: unmatched patterns, including an unauthenticated provider wildcard, stay verbatim and ordered.
    expect(adapter.catalog.modelsContext().persistedScopeIds).toEqual(["openai/gpt-5-mini", "anthropic/*", "missing/pattern", "openai/gpt-5"]);
    runtime.settingsValues.set("EnabledModels", ["openai/*"]);
    expect(adapter.catalog.modelsContext().persistedScopeIds).toEqual(["openai/gpt-5", "openai/gpt-5-mini"]);

    adapter.catalog.setSessionModelScope(["openai/gpt-5-mini", "missing/pattern", "openai/gpt-5"]);
    expect(runtime.session.calls.at(-1)).toBe("scoped:2");
    adapter.catalog.setSessionModelScope([]);
    expect(runtime.session.calls.at(-1)).toBe("scoped:0");

    adapter.catalog.persistModelScope(["openai/gpt-5-mini", "openai/gpt-5"]);
    expect(runtime.settingsValues.get("EnabledModels")).toEqual(["openai/gpt-5-mini", "openai/gpt-5"]);
    adapter.catalog.persistModelScope(["openai/gpt-5", "openai/gpt-5-mini"]);
    expect(runtime.settingsValues.get("EnabledModels")).toEqual(["openai/gpt-5", "openai/gpt-5-mini"]);
    adapter.catalog.persistModelScope([]);
    expect(runtime.settingsValues.get("EnabledModels")).toBeUndefined();

    runtime.modelRefreshModels = [{ provider: "openai", id: "gpt-6", name: "GPT-6" }];
    await expect(adapter.catalog.refreshModels(new AbortController().signal)).resolves.toEqual({
      models: [{ provider: "openai", id: "gpt-6", name: "GPT-6" }],
      status: "Model catalogs refreshed.",
      statusKind: "success",
    });
    runtime.modelRefreshResult = { aborted: true, errors: new Map() };
    await expect(adapter.catalog.refreshModels(new AbortController().signal)).resolves.toMatchObject({ status: "Model refresh timed out; showing cached models.", statusKind: "warning" });
    runtime.modelRefreshResult = { aborted: false, errors: new Map([["openai", new Error("offline")]]) };
    await expect(adapter.catalog.refreshModels(new AbortController().signal)).resolves.toMatchObject({ status: "Could not refresh openai; showing cached models.", statusKind: "warning" });
    await adapter.dispose();
  });

  it("switches the current model without persisting, refreshes on a miss, and fails a model that stays unavailable", async () => {
    const { adapter, runtime } = await bareFixture();
    await expect(adapter.executeWorkflow({ command: "models", argument: "" })).resolves.toMatchObject({ outcome: "requires-selection", messageKind: "silent" });
    await expect(adapter.executeWorkflow({ command: "models", argument: "gpt" })).resolves.toMatchObject({ outcome: "requires-selection", detail: "gpt", messageKind: "silent" });
    expect(runtime.session.calls).not.toContain("setModel");

    await expect(adapter.executeWorkflow({ command: "models", argument: "", selection: "openai/gpt-5" })).resolves.toMatchObject({
      outcome: "completed", message: "Model: gpt-5",
    });
    expect(runtime.session.calls).toContain("setModel");
    expect(runtime.session.lastSetModelOptions).toEqual({ persist: false });
    expect(adapter.view().activeModel).toMatchObject({ providerId: "openai", modelId: "gpt-5" });

    runtime.modelRefreshModels = [{ provider: "openai", id: "gpt-6", name: "GPT-6" }];
    await expect(adapter.executeWorkflow({ command: "models", argument: "", selection: "openai/gpt-6" })).resolves.toMatchObject({
      outcome: "completed",
      message: "Model: gpt-6",
      messages: [{ kind: "status", message: "Refreshing model catalogs…" }, { kind: "status", message: "Model: gpt-6" }],
    });
    expect(runtime.session.lastSetModelOptions).toEqual({ persist: false });

    runtime.modelRefreshModels = undefined;
    runtime.modelRefreshResult = { aborted: false, errors: new Map([["openai", new Error("offline")]]) };
    await expect(adapter.executeWorkflow({ command: "models", argument: "", selection: "openai/missing" })).resolves.toMatchObject({
      outcome: "failed",
      message: "Model not found: openai/missing",
      messages: [
        { kind: "status", message: "Refreshing model catalogs…" },
        { kind: "warning", message: "Could not refresh openai; searching cached models." },
        { kind: "error", message: "Model not found: openai/missing" },
      ],
    });

    runtime.modelRefreshError = new Error("network down");
    await expect(adapter.executeWorkflow({ command: "models", argument: "", selection: "anthropic/claude" })).resolves.toMatchObject({
      outcome: "failed",
      message: "Model not found: anthropic/claude",
      messages: [
        { kind: "status", message: "Refreshing model catalogs…" },
        { kind: "warning", message: "Could not refresh model catalogs: network down" },
        { kind: "error", message: "Model not found: anthropic/claude" },
      ],
    });
    runtime.modelRefreshError = undefined;

    runtime.session.setModelFails = true;
    await expect(adapter.executeWorkflow({ command: "models", argument: "", selection: "openai/gpt-6" })).resolves.toMatchObject({
      outcome: "failed", message: "selection failed", messageKind: "error",
    });
    runtime.session.setModelFails = false;
    await adapter.dispose();
  });

  it("ignores the session scope when resolving an explicit selection and cancels after disposal", async () => {
    const { adapter, runtime } = await bareFixture(runtime => {
      runtime.allModels = [{ provider: "openai", id: "gpt-5", name: "GPT-5" }, { provider: "openai", id: "gpt-5-mini", name: "GPT-5 Mini" }];
    });
    (runtime.session as { scopedModels?: unknown }).scopedModels = [{ model: runtime.allModels[1] }];
    await expect(adapter.executeWorkflow({ command: "models", argument: "", selection: "openai/gpt-5" })).resolves.toMatchObject({
      outcome: "completed", message: "Model: gpt-5",
    });
    expect(runtime.session.lastSetModelOptions).toEqual({ persist: false });
    let finish!: (value: unknown) => void;
    runtime.modelRefreshResult = new Promise(resolve => { finish = resolve; });
    runtime.modelRefreshModels = [{ provider: "openai", id: "gpt-7", name: "GPT-7" }];
    const pending = adapter.executeWorkflow({ command: "models", argument: "", selection: "openai/gpt-7" });
    await adapter.dispose();
    finish({ aborted: false, errors: new Map() });
    await expect(pending).resolves.toMatchObject({ outcome: "cancelled", messageKind: "silent" });
    expect(runtime.session.calls.filter(call => call === "setModel")).toHaveLength(1);
  });
});
