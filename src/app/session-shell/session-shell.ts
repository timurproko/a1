import type { OwnedUiEvent, OwnedUiExitBlocker, OwnedUiExitReadiness, OwnedUiSessionLifecyclePort, OwnedUiShellSelectorOption } from "../../contracts/owned-ui/index.js";
import type { TerminalComponentPort, TerminalInputListenerResult, TerminalInputSurfaceKind, TerminalOverlayHandle, TerminalPointerSurface } from "../../contracts/presentation/index.js";
import { SessionTerminalPresentation } from "./session-terminal-presentation.js";
import { ShellClipboard } from "./shell-clipboard.js";
import type { CopyResult } from "./response-copy-protocol.js";
import { SessionPromptHistory } from "./session-prompt-history.js";
import { shellResourceEntries } from "./resource-labels.js";
import { SessionDialogCoordinator } from "./dialog-coordinator.js";
import { LoginInteraction } from "./login-interaction.js";
import { PromptSubmission } from "./prompt-submission.js";
import { SessionConcerns } from "./session-concern.js";
import { composeExitText, SessionStopLatch } from "./session-lifecycle.js";
import { openWorkflowSelector, selectSessionCwdRecovery } from "./workflow-router.js";
import { SessionSelectors } from "./session-selectors.js";
import { bindSessionSettings, bindShellSettings } from "./settings-bindings.js";
import {
  promptSuggestionSurface,
  suggestionPresentationBlockReason,
} from "./suggestion-surface.js";
import { CLEAR_EXIT_INTERVAL_MS, boundedCleanup } from "../../foundation/terminal-cleanup/terminal-reset.js";
import { OWNED_UI_HIDDEN_COMMAND_NAMES } from "../../contracts/owned-ui/index.js";
import type {
  OwnedUiCommand,
  OwnedUiCommandResult,
  OwnedUiSessionBackend,
  OwnedUiSessionViewModel,
  OwnedUiThinkingLevel,
  OwnedUiWorkflowInteractionHost,
  OwnedUiWorkflowRequest,
  OwnedUiWorkflowResult,
  OwnedUiWorkflowRoute,
} from "../../contracts/owned-ui/index.js";
import { copyAcknowledgementText, type SelectionCopySnapshot } from "../../ui/components/selection-copy.js";
import { ShellPromptSuggestions } from "./shell-prompt-suggestions.js";
import type {
  OwnedUiShellExtensionUiBridge,
  OwnedUiShellHotkeysPresentation,
  OwnedUiShellProgramStatusReporter,
  OwnedUiShellSkillSummary,
} from "../../contracts/owned-ui/index.js";
import type { TerminalDamageDecision, TerminalRuntimePort } from "../../contracts/presentation/index.js";
import {
  OwnedUiTerminalHost,
  componentRuntime,
  sessionTerminalHostOptions,
  type OwnedUiHostedPresenter,
  type OwnedUiPresenterRelease,
  type OwnedUiPresenterTerminal,
} from "./shell-host.js";


import {
  STREAM_PRESENTATION_INTERVAL_MS,
  StreamPresentationCoalescer,
} from "./stream-presentation-coalescer.js";
import {
  OwnedUiSessionShellRoot,
  type OwnedUiSessionShellOptions,
  type OwnedUiShellHistoryOptions,
  type OwnedUiShellPresentationOptions,
  type OwnedUiShellPromptImagesOptions,
  type OwnedUiShellSkillsOptions,
  type PinnedLayoutPart,
  type PinnedLayoutParts,
} from "./session-shell-root.js";

// Invariant: a disposed shell leaves the engine a host that holds no reference back to it.
const DETACHED_WORKFLOW_INTERACTION: OwnedUiWorkflowInteractionHost = { prompt: async () => null, notify() {} };

export {
  OwnedUiSessionShellRoot,
  type OwnedUiSessionShellOptions,
  type OwnedUiShellDiagnosticOptions,
  type OwnedUiShellEngineOptions,
  type OwnedUiShellHistoryOptions,
  type OwnedUiShellPresentationOptions,
  type OwnedUiShellPromptImagesOptions,
  type OwnedUiShellSharedServices,
  type OwnedUiShellSkillsOptions,
  type OwnedUiShellSuggestionOptions,
} from "./session-shell-root.js";
export { OwnedUiTerminalHost, sessionTerminalHostOptions, type OwnedUiTerminalHostOptions } from "./shell-host.js";
export { formatSessionResumeCommand, quoteCommandArgument, type SessionResumeCommandMetadata } from "./session-lifecycle.js";

/**
 * Presents one engine session: its transcript root, editor, controllers, submission, workflows, and dialogs.
 * It reaches the terminal only through its terminal host's handle, and paints only while it is attached.
 */
export class OwnedUiSessionPresenter implements OwnedUiHostedPresenter, OwnedUiSessionLifecyclePort {
  readonly backend: OwnedUiSessionBackend;
  readonly #presenters: OwnedUiSessionShellOptions["presenters"];
  readonly selectors: SessionSelectors;
  readonly root: OwnedUiSessionShellRoot;
  readonly #host: OwnedUiTerminalHost;
  readonly #terminal: OwnedUiPresenterTerminal;
  readonly #submission: PromptSubmission;
  readonly #login: LoginInteraction;
  readonly #concerns: SessionConcerns;
  readonly #unsubscribe: () => void;
  #promptSuggestions: ShellPromptSuggestions | undefined;
  readonly #promptImages: OwnedUiShellPromptImagesOptions | null;
  readonly #skills: OwnedUiShellSkillsOptions | null;
  #installedCommandSignature = "";
  #history: SessionPromptHistory | null = null;
  readonly #extensionBridge: OwnedUiShellExtensionUiBridge;
  readonly #stop = new SessionStopLatch();
  readonly #dialogs: SessionDialogCoordinator;
  #sequence = 0;
  #started = false;
  #disposed = false;
  #released: OwnedUiPresenterRelease | undefined;
  #shutdownPromise: Promise<OwnedUiCommandResult> | undefined;
  #disposePromise: Promise<void> | undefined;
  #layoutParts: PinnedLayoutParts | undefined;
  // Invariant: translated startup diagnostics create at most one dock notice per kind per shell.
  #startupTrustHandled = false;
  readonly #customViewport: boolean;
  readonly #clipboard: ShellClipboard;
  // Rationale: only an executor this shell created owns a spare copy helper worth warming and disposing.
  #copyIntentSequence = 0;
  readonly #unbindClipboardWriter: () => void;
  readonly #reloadPresentation: OwnedUiShellPresentationOptions["reload"];
  readonly #streamPresentation: StreamPresentationCoalescer;
  readonly #inputCoordination: boolean;
  readonly #unbindShellSettings: () => void;
  readonly #unbindSessionSettings: () => void;
  readonly #terminalPresentation = new SessionTerminalPresentation({
    terminal: () => this.#terminal,
    programStatus: () => this.#programStatus,
    titleEnabled: () => this.#customViewport && this.#started && !this.#disposed,
    binding: () => this.backend.identity.sessionBindingGeneration,
    nameFrame: frame => this.root.footer.setNameReveal?.(frame) ?? false,
  });
  readonly #programStatus: OwnedUiShellProgramStatusReporter;
  #fullscreenExitOutput: "transcript" | "resume-hint" = "transcript";
  #lastClearTime = 0;
  #lastEscapeTime = 0;
  #sessionGeneration: number;
  #sessionBindingGeneration: number;

  constructor(host: OwnedUiTerminalHost, options: OwnedUiSessionShellOptions) {
    const { backend, cwd, routeHost, startupRoute, sessionLayout } = options.engine;
    const {
      terminal, startup, viewportSettings,
      reload: reloadPresentation, stream: streamPresentationOptions, input: inputPresentation,
    } = options.presentation ?? {};
    const { clipboard, responseCopy, paste: pasteDiagnostics, pastePreparation } = options.diagnostics ?? {};
    const promptHistory = options.history;
    const { clipboard: sharedClipboard, keybindings: sharedKeybindings } = options.shared ?? {};
    this.backend = backend;
    this.#presenters = options.presenters;
    this.#sessionGeneration = this.backend.identity.sessionGeneration;
    this.#sessionBindingGeneration = this.backend.identity.sessionBindingGeneration;
    this.#customViewport = sessionLayout === "custom-viewport";
    this.#inputCoordination = inputPresentation?.coordination !== false;
    this.#host = host;
    this.#terminal = host.connect(this);
    // Invariant: owned prompt limits and collapsed skills are bare-A1 replacements; comparison profiles keep pinned behavior.
    this.#promptImages = this.#customViewport ? options.promptImages ?? null : null;
    this.#skills = this.#customViewport ? options.skills ?? null : null;
    // Invariant: construction is transactional. Each binding registers its release as it is made, and a
    // throw releases them in reverse, so a shell that never finished constructing holds nothing.
    const constructed: (() => void)[] = [() => host.disconnect(this)];
    try {
      this.#clipboard = new ShellClipboard({
        ownedCopy: this.#customViewport, substituteTerminal: terminal !== undefined,
        ...(sharedClipboard === undefined ? {} : { shared: sharedClipboard }),
        ...(clipboard === undefined ? {} : { clipboard }),
        ...(responseCopy === undefined ? {} : { responseCopy }),
        ...(pastePreparation === undefined ? {} : { pastePreparation }),
        disposed: () => this.#disposed,
        terminalAttached: () => this.#terminal.running && this.#terminal.attached,
        writeControl: control => this.#terminal.writeControl(control),
      });
      constructed.push(() => this.#clipboard.dispose());
      const pastePreparationOptions = this.#clipboard.pastePreparation();
      this.root = new OwnedUiSessionShellRoot(this.backend.session.view(), cwd, { presentation: options.presenters, components: options.presenters.components,
        getColumns: () => this.#terminal.viewport().columns,
        getRows: () => this.#terminal.viewport().rows,
        requestRender: force => this.#terminal.requestRender(force),
        requestHyperlinkCleanup: rows => this.#terminal.requestHyperlinkCleanup(rows),
        onViewportFrame: frame => {
          const overlayActive = this.#terminal.hasOverlay();
          // Invariant: overlays compose the complete row, including its gutter. A late rail
          // paint would bypass backdrop styling or overwrite a panel reaching the last column.
          this.#terminal.armFrame(overlayActive ? { ...frame.descriptor, railCells: [] } : frame.descriptor, {
            overlayActive,
            selectionActive: this.root.hasActiveSelection(),
            replacementSurfaceActive: !this.root.usesDefaultInputSurface(),
          });
        },
        enableDockInputReuse: inputPresentation?.viewportReuse !== false,
        persistentHistory: this.#customViewport && promptHistory !== undefined,
        ...(promptHistory === undefined ? {} : { historyEditor: promptHistory.editor }),
        onSubmit: text => { void this.submit(text).catch(() => this.#submission.reportError()); },
        onPasteRejected: error => this.#submission.reportError(error),
        onInterrupt: () => { void this.interrupt(); },
        onClear: () => { void this.clearOrExit(); },
        onExit: () => { void this.shutdown(); },
        onModelSelect: () => this.#customViewport ? this.selectors.showModelsDialog() : this.selectors.showModelSelector(),
        onModelCycle: direction => { void this.cycleModel(direction); },
        onThinkingCycle: () => { void this.cycleThinkingLevel(); },
        onThinkingToggle: () => {
          this.root.toggleThinkingVisibility();
          this.#terminal.requestRender();
        },
        onMessageCopy: () => { void this.runWorkflow({ command: "copy", argument: "" }); },
        onFollowUp: () => { void this.queueFollowUp().catch(() => this.#submission.reportError()); },
        onDequeue: () => this.restoreQueuedInput(),
        onEditorChange: text => {
          this.#submission.noteEditorChange();
          this.#promptSuggestions?.abortPending();
          if (text.length === 0) {
            // Concurrency: the editor synchronizes deletion-owned autocomplete after onChange.
            // Reassert retained ghost text in the microtask before Pi emits its scheduled frame.
            queueMicrotask(() => this.#promptSuggestions?.restoreAvailable());
          }
          this.root.reconcilePromptImageLimitNotice(text);
        },
        onPromptSuggestionAccepted: () => this.#promptSuggestions?.accept(),
        onPromptSuggestionEligibilityChanged: () => {
          queueMicrotask(() => this.#promptSuggestions?.restoreAvailable());
        },
        onInputSurfaceChanged: () => {
          this.#promptSuggestions?.invalidate();
          this.#history?.synchronize();
        },
        onCopyText: (text, cut) => {
          const delivery = this.#clipboard.copyText(text);
          if (delivery !== undefined) this.#trackCopy(delivery, cut ? undefined : text.length);
        },
        readClipboardContent: signal => this.#clipboard.readContent(signal),
        captureClipboardPaste: () => this.#clipboard.capturePaste(),
        ...(pasteDiagnostics === undefined ? {} : { pasteDiagnostics: pasteDiagnostics }),
        ...(pastePreparationOptions === undefined ? {} : { pastePreparation: pastePreparationOptions }),
        ...(sharedKeybindings === undefined ? {} : { keybindings: sharedKeybindings }),
        ...(this.#promptImages === null ? {} : { promptImageLimit: this.#promptImages.limit }),
        skillsPresentation: () => this.#skills?.presentation() ?? "expand",
      }, {
        ...startup,
        resources: startup?.resources ?? shellResourceEntries(this.backend),
      }, this.backend.identity.agentDir, this.#presenters.transcriptRenderers(), sessionLayout, {
        resolve: assetId => this.backend.extensions.resolveTranscriptImage(assetId),
      });
      // Invariant: the presenter owns its root (theme subscription and helper clients) and disposes it once the
      // terminal no longer renders it.
      constructed.push(() => this.root.dispose());
      this.#dialogs = new SessionDialogCoordinator({
        terminal: this.#terminal, root: this.root,
        routeHost: routeHost ?? null, dialogs: options.presenters.components.dialogs, inPlaceSession: this.#customViewport,
        presentation: options.presenters, viewport: () => this.#terminal.viewport(),
        disposed: () => this.#disposed,
        exit: () => { void this.shutdown(); },
        ...(startupRoute === undefined ? {} : { startupRoute }),
        ...(this.#customViewport ? { editName: command => this.runWorkflow({ command, argument: "" }) } : {}),
      });
      constructed.push(() => this.#dialogs.dispose());
      this.selectors = this.#createSelectors(options.presenters);
      const initialPiSettings = this.backend.settings.snapshot();
      this.#programStatus = options.presenters.components.chrome.programStatusReporter(
        status => this.#terminal.setProgramStatus(status),
        () => this.view().status.footer?.sessionName ?? undefined,
      );
      this.#login = new LoginInteraction({
        terminal: this.#terminal, root: this.root, programStatus: this.#programStatus, dialogs: options.presenters.components.dialogs,
        syncProgress: () => this.#terminalPresentation.syncProgress(this.view()),
      });
      this.#submission = this.#createSubmission(cwd);
      this.#reloadPresentation = reloadPresentation;
      this.#streamPresentation = new StreamPresentationCoalescer(() => this.#terminal.requestRender(),
        streamPresentationOptions?.intervalMs ?? STREAM_PRESENTATION_INTERVAL_MS, streamPresentationOptions?.scheduler);
      constructed.push(() => this.#streamPresentation.dispose());
      this.#promptSuggestions = new ShellPromptSuggestions(this.#customViewport ? options.suggestions : undefined, promptSuggestionSurface(
        this.root,
        identity => suggestionPresentationBlockReason(identity,
          { disposed: this.#disposed, view: this.view(), sessionGeneration: this.backend.identity.sessionGeneration },
          () => this.root.promptSuggestionPresentationBlockReason()),
        () => this.#terminal.requestRender(),
      ), this.backend.session.view());
      constructed.push(() => this.#promptSuggestions?.dispose());
      this.#fullscreenExitOutput = initialPiSettings.fullscreenExitOutput;
      this.#unbindShellSettings = bindShellSettings({
        customViewport: this.#customViewport, promptImages: this.#promptImages, skills: this.#skills,
        viewport: viewportSettings, historyScope: promptHistory?.onScopeChange,
      }, {
        root: this.root,
        promptImageLimitChanged: () => { if (!this.#disposed && this.root.reconcilePromptImageLimitNotice()) this.#terminal.requestRender(); },
        skillsChanged: () => {
          // Invariant: reinstalling drops extension provider wrappers, so an unrelated setting change leaves the list alone.
          if (this.#disposed || this.#commandListSignature() === this.#installedCommandSignature) return;
          this.#installAutocompleteCommands();
          this.#terminal.requestRender();
        },
        historyScopeChanged: scope => this.#rebindTranscript(scope),
      });
      constructed.push(this.#unbindShellSettings);
      this.#unbindSessionSettings = bindSessionSettings(this.backend.settings, initialPiSettings, {
        terminal: this.#terminal,
        root: this.root,
        setTerminalProgress: enabled => {
          this.#terminalPresentation.progressEnabled = enabled;
          if (this.#terminal.running) this.#terminalPresentation.syncProgress(this.view());
        },
      }, { customViewport: this.#customViewport });
      constructed.push(this.#unbindSessionSettings);
      if (this.#customViewport && promptHistory !== undefined) {
        this.#history = this.#createHistory(promptHistory);
        constructed.push(() => { void this.#history?.close().catch(() => false); });
      }
      this.#extensionBridge = this.#createExtensionBridge();
      constructed.push(() => this.#extensionBridge.dispose());
      this.#concerns = this.#createConcerns();
      constructed.push(() => this.backend.workflows.setWorkflowInteractionHost(DETACHED_WORKFLOW_INTERACTION));
      this.backend.workflows.setWorkflowInteractionHost({
        startLogin: request => this.#login.start(request),
        prompt: request => this.#login.requestInput(request),
        notify: event => this.#login.notify(event),
        publish: message => {
          this.root.workflow.appendMessage(message);
          this.#terminal.requestRender();
        },
        finishLogin: () => this.#login.finish(),
      });
      this.#installAutocompleteCommands();
      this.#unsubscribe = this.backend.session.onEvent(event => this.#onSessionEvent(event));
      constructed.push(this.#unsubscribe);
      this.#unbindClipboardWriter = this.#clipboard.responseCopy === null ? () => {}
        : this.backend.extensions.bindClipboardWriter(text => this.#clipboard.writeForExtension(text));
      constructed.push(this.#unbindClipboardWriter);
      if (this.backend.session.view().lifecycle === "stopped") this.#stop.resolve();
    } catch (error) {
      for (const release of constructed.reverse()) {
        try { release(); } catch { /* Rationale: the construction failure is the error worth reporting. */ }
      }
      throw error;
    }
  }

  view(): OwnedUiSessionViewModel {
    return this.backend.session.view();
  }

  get terminalHost(): OwnedUiTerminalHost {
    return this.#host;
  }

  render(width: number): readonly string[] {
    const rows = this.root.render(width);
    // Invariant: ordinary frames keep content-independent rail paint; overlays must receive
    // the complete gutter before composition so their backdrop and panel own every screen cell.
    if (!this.#customViewport || this.#terminal.hasOverlay()) return rows;
    return this.root.viewport.frame?.terminalRows ?? rows;
  }

  handleInput(data: string): void {
    this.root.handleInput(data);
  }

  invalidate(): void {
    this.root.invalidate();
  }

  setFocused(focused: boolean): void {
    this.root.setFocused(focused);
    if (!focused) this.#terminalPresentation.nameReveal.stop();
  }

  inputCoordinationSurface(): TerminalInputSurfaceKind {
    return this.root.inputCoordinationSurface();
  }

  setOverlaySurfaces(surfaces: readonly TerminalPointerSurface[] | null): void {
    this.root.viewport.setOverlaySurfaces(surfaces);
  }

  noteImmediatePresentation(): void {
    this.#streamPresentation.noteImmediatePresentation();
  }

  layoutPart(part: PinnedLayoutPart): TerminalComponentPort {
    this.#layoutParts ??= this.root.layoutParts();
    return this.#layoutParts[part];
  }

  activated(): void {
    this.#terminalPresentation.nameReveal.stop();
    const view = this.view();
    this.#terminalPresentation.syncProgress(view);
    this.#terminalPresentation.syncTitle(view, true);
  }

  handleViewportInput(data: string): TerminalInputListenerResult | undefined {
    if (!this.#inputCoordination) this.#streamPresentation.noteImmediatePresentation();
    if (this.#customViewport && this.#dialogs.canOpenApps()
      && this.root.editor.matchesAction?.(data, "owned.apps.open")) {
      this.#dialogs.showApps();
      return { consume: true };
    }
    // Compatibility: route modal paging and boundary keys before Pi's fullscreen handlers.
    const isDefault = this.root.usesDefaultInputSurface();
    if (this.#dialogs.handleInputRouteInterrupt(data)) return { consume: true };
    if (!this.#terminal.hasOverlay() && !isDefault
      && (this.root.editor.matchesTerminalKey(data, "pageUp")
        || this.root.editor.matchesTerminalKey(data, "pageDown"))) {
      this.root.handleInput(data);
      this.#terminal.requestRender();
      return { consume: true };
    }
    if (!this.#terminal.hasOverlay() && (this.root.editor.matchesTerminalKey(data, "home")
      || this.root.editor.matchesTerminalKey(data, "end")
      || !isDefault && (this.root.editor.matchesTerminalKey(data, "ctrl+home")
        || this.root.editor.matchesTerminalKey(data, "ctrl+end")))) {
      if (isDefault) this.root.handleViewportPreInput(data, true);
      this.root.handleInput(data);
      this.#terminal.requestRender();
      return { consume: true };
    }
    // Invariant: geometry must belong to the painted frame, including newly opened/nested
    // surfaces. Steady pointer input does not trigger a synchronous composition.
    const viewport = this.#terminal.viewport();
    if (data.includes("\u001b[<") && !this.root.viewportInputGeometryReady(viewport.columns, viewport.rows)) {
      this.#terminal.renderNow();
    }
    const nameRouted = this.#dialogs.nameEditing?.handleInput(data) ?? { data, consumed: false };
    data = nameRouted.data;
    if (nameRouted.consumed && data.length === 0) return { consume: true };
    const routed = this.root.handleViewportPreInput(data, true, Date.now(),
      this.root.usesDefaultInputSurface() && !this.#terminal.hasFocusedOverlay());
    if (routed.copySelection !== undefined) {
      const snapshot = routed.copySelection;
      this.#trackCopy(this.#clipboard.copySelection(snapshot), copyCharacters(snapshot));
    }
    if (routed.copyLastMessage) void this.runWorkflow({ command: "copy", argument: "" });
    if (!routed.consumed) return !nameRouted.consumed && routed.data === data ? undefined : { data: routed.data };
    return routed.data.length === 0 ? { consume: true } : { data: routed.data };
  }

  #onSessionEvent(event: OwnedUiEvent): void {
    // Invariant: once disposal begins no event touches the view; only the stop still settles the shell.
    if (this.#disposed) {
      if (event.type === "session-lifecycle" && event.lifecycle === "stopped") this.#stop.settleAfter(() => this.dispose());
      return;
    }
    // Performance: a streamed chunk names one block, and touching only that block is what keeps the
    // cost of a chunk the same in a long session as in a new one. Everything else
    // resynchronizes the view, which is cheap next to re-reading the transcript.
    if (event.type === "agent-run-started") {
      this.#promptSuggestions?.invalidate();
      this.root.viewport.resumeFollowing();
    }
    if (event.type === "assistant-message-completed" && !event.successful) {
      this.#programStatus.setErrorMessage(this.view().status.diagnostics.at(-1));
    }
    if (event.type === "agent-run-started" || event.type === "assistant-message-completed" || event.type === "agent-run-settled") {
      this.#programStatus.handleEvent(event);
    }
    if (event.type === "assistant-message-completed") {
      this.root.viewport.noteCompletedAssistantMessage();
      this.#promptSuggestions?.route(event, () => this.root.promptSuggestionPrepareBlockReason());
    }
    const semanticOnly = event.type === "agent-run-started" || event.type === "assistant-message-completed";
    const view = event.type === "transcript-block" && this.#sessionGeneration === this.backend.identity.sessionGeneration
      ? this.#syncBlock(event.block)
      : semanticOnly ? this.view() : this.#syncView();
    this.#terminalPresentation.syncProgress(view);
    this.#promptSuggestions?.noteView(view, this.backend.identity.sessionGeneration !== this.#sessionGeneration);
    if (event.type === "status" && /^(Retrying|Compacting)/.test(event.status.workingMessage ?? "")) {
      this.#promptSuggestions?.invalidate();
    }
    if (event.type === "agent-run-settled") {
      this.#promptSuggestions?.route(event, () => this.root.promptSuggestionPrepareBlockReason());
    }
    if (event.type === "session-lifecycle" && event.lifecycle === "stopped") this.#stop.settleAfter(() => this.dispose());
  }

  #trackCopy(delivery: Promise<CopyResult> | undefined, count?: number): void {
    const intent = ++this.#copyIntentSequence;
    void delivery?.then(({ outcome }) => {
      if (count === undefined || this.#disposed || !this.#terminal.running || intent !== this.#copyIntentSequence
        || outcome !== "delivered" && outcome !== "submitted-unverified") return;
      this.root.chrome.showCopyAcknowledgement(copyAcknowledgementText(count));
    });
  }

  start(): void {
    if (this.#started) return;
    this.#started = true;
    this.#terminal.start();
    this.#terminalPresentation.syncTitle(this.view());
    this.#history?.start();
    this.#terminalPresentation.syncProgress(this.view());
    void this.backend.extensions.bindExtensionUi(this.#extensionBridge.context, () => { void this.shutdown(); });
    this.#syncView();
    // Performance: the spare clipboard helpers fork after the first frame is out, so startup never waits on them.
    setImmediate(() => {
      if (this.#disposed || !this.#customViewport) return;
      this.#dialogs.presentStartupRoute();
      void this.#presenters.components.dialogs.lazySelectors().then(selectors => selectors.prepare()).catch(() => {});
      this.root.promptChips.warm();
      this.#clipboard.warm();
    });
  }

  waitUntilStopped(): Promise<void> {
    return this.#stop.stopped;
  }

  async submit(text: string): Promise<OwnedUiCommandResult> {
    return this.#submission.submit(text);
  }

  async clearOrExit(now = Date.now()): Promise<OwnedUiCommandResult> {
    this.#promptSuggestions?.abortPending();
    if (now - this.#lastClearTime < CLEAR_EXIT_INTERVAL_MS) return this.shutdown();
    this.root.editor.setText("");
    this.#lastClearTime = now;
    this.#terminal.requestRender();
    return { outcome: "completed", diagnostic: null };
  }

  async interrupt(now = Date.now()): Promise<OwnedUiCommandResult> {
    this.#promptSuggestions?.invalidate();
    if (this.#submission.waiting > 0) {
      this.#submission.cancelWaiting();
      return { outcome: "completed", diagnostic: null };
    }
    if (this.view().lifecycle === "busy") return this.abort();
    if (this.root.editor.getText().trim().length > 0) {
      this.root.editor.setText("");
      return { outcome: "completed", diagnostic: null };
    }

    // Compatibility: match Pi: with an empty editor, two escapes inside 500 ms open the
    // configured session navigator. The first escape intentionally does not
    // interrupt or mutate the prompt.
    const action = this.backend.settings.snapshot().doubleEscapeAction;
    if (action === "none") return { outcome: "rejected", diagnostic: "nothing to interrupt" };
    if (now - this.#lastEscapeTime < 500) {
      this.#lastEscapeTime = 0;
      if (action === "tree") await this.selectors.showTreeSelector();
      else this.selectors.showForkSelector();
      return { outcome: "completed", diagnostic: null };
    }
    this.#lastEscapeTime = now;
    return { outcome: "completed", diagnostic: null };
  }

  async abort(): Promise<OwnedUiCommandResult> {
    return this.#submission.execute(this.#simple("abort"));
  }

  async setThinkingLevel(thinkingLevel: OwnedUiThinkingLevel): Promise<OwnedUiCommandResult> {
    return this.#submission.execute({
      type: "set-thinking-level",
      correlationId: this.#correlation("thinking"),
      sessionId: this.backend.identity.sessionId,
      thinkingLevel,
    });
  }

  async cycleThinkingLevel(): Promise<OwnedUiCommandResult> {
    const levels: readonly OwnedUiThinkingLevel[] = ["off", "minimal", "low", "medium", "high", "xhigh"];
    const current = Math.max(0, levels.indexOf(this.view().thinkingLevel));
    return this.setThinkingLevel(levels[(current + 1) % levels.length] ?? "off");
  }

  async cycleModel(direction: "forward" | "backward"): Promise<OwnedUiCommandResult> {
    const result = await this.backend.workflows.cycleModelWorkflow(direction);
    this.root.workflow.appendResult(result);
    this.#terminal.requestRender();
    return workflowAdapterResult(result);
  }

  async queueFollowUp(): Promise<OwnedUiCommandResult> {
    return this.#submission.queueFollowUp(this.root.editor.getText());
  }

  restoreQueuedInput(): void {
    this.#submission.restoreQueued();
  }

  showSelector(
    title: string,
    options: readonly OwnedUiShellSelectorOption[],
    onSelect: (id: string) => void,
    onCancel?: () => void,
  ): TerminalOverlayHandle {
    return this.#dialogs.showSelector(title, options, onSelect, onCancel);
  }

  /**
   * Exit readiness for an external supervisor. Read-only: nothing is cleared, dismissed or interrupted.
   * Whitespace-only drafts count as non-empty; an unknown queue count counts as pending input.
   */
  readiness(): OwnedUiExitReadiness {
    const view = this.view();
    const stopping = this.#disposed || this.#shutdownPromise !== undefined
      || view.lifecycle === "stopping" || view.lifecycle === "stopped" || view.lifecycle === "failed";
    const editorEmpty = this.root.editor.getText().length === 0;
    const pendingSubmissions = this.#submission.waiting;
    const queued = this.backend.identity.disposed ? null : this.backend.workflows.queuedWorkflowCount();
    const overlayOpen = this.#terminal.hasOverlay() || view.dialog !== null || view.overlay !== null;
    const blockers: OwnedUiExitBlocker[] = [];
    if (stopping) blockers.push("session-stopping");
    else if (view.lifecycle !== "ready") blockers.push("session-busy");
    if (!editorEmpty) blockers.push("editor-not-empty");
    if (pendingSubmissions > 0 || queued === null || queued > 0) blockers.push("pending-input");
    if (overlayOpen) blockers.push("overlay-open");
    return { lifecycle: view.lifecycle, editorEmpty, pendingSubmissions, queuedInput: queued ?? 0, overlayOpen, exitAdmissible: blockers.length === 0, blockers };
  }

  /**
   * Admits the ordinary quit path when nothing would be lost. Synchronous by contract: the check and the
   * admission share one turn. The pending shutdown promise itself is the single-shot admission marker; the
   * quit starts on the next macrotask so the caller's acknowledgement is written before teardown can close
   * the control transport.
   */
  requestExit(): { readonly admitted: true } | { readonly admitted: false; readonly blocker: OwnedUiExitBlocker } {
    const { blockers } = this.readiness();
    if (blockers.length > 0) return { admitted: false, blocker: blockers[0]! };
    void this.shutdown(true).catch(() => {});
    return { admitted: true };
  }

  shutdown(deferred = false): Promise<OwnedUiCommandResult> {
    this.#shutdownPromise ??= (deferred ? new Promise<void>(resolve => setImmediate(resolve)).then(() => this.#shutdown()) : this.#shutdown()).finally(() => {
      // Invariant: a failed quit is retryable, including by a later external exit request; ordinary shutdown
      // has disposed the shell already.
      if (!this.#disposed) this.#shutdownPromise = undefined;
    });
    return this.#shutdownPromise;
  }

  async #shutdown(): Promise<OwnedUiCommandResult> {
    try {
      const quit = this.backend.workflows.executeWorkflow({ command: "quit", argument: "" });
      // Invariant: a slow or hung engine quit never holds the terminal past the cleanup deadline. The
      // shell restores it then, and the result still waits for the engine to finish quitting.
      const timedOut = await boundedCleanup(() => quit.catch(() => {})).then(() => false, () => true);
      if (timedOut) await this.dispose();
      const result = await quit;
      await this.dispose();
      return workflowAdapterResult(result);
    } finally {
      this.#stop.resolve();
    }
  }

  async runWorkflow(request: OwnedUiWorkflowRequest): Promise<OwnedUiCommandResult> {
    if (request.command === "quit") return this.shutdown();
    if (this.#customViewport && request.command === "name" && request.argument.trim().length === 0) {
      void this.#extensionBridge.input("Session Name", "Enter name", { initialValue: this.view().status.footer?.sessionName ?? "", sessionNameEditing: true }).then(value => {
        if (this.#disposed || value === undefined || value.trim().length === 0) return;
        return this.runWorkflow({ ...request, argument: value });
      }).catch(error => {
        if (this.#disposed) return;
        this.root.workflow.appendResult({ command: "name", outcome: "failed", message: error instanceof Error ? error.message : String(error) });
        this.#terminal.requestRender();
      });
      return { outcome: "completed", diagnostic: null };
    }
    const copyGeneration = request.command === "copy" ? this.backend.identity.sessionBindingGeneration : undefined;
    if (request.command === "login" && request.selection !== undefined) {
      const setup = this.backend.catalog.pinnedAmbientAuthentication(request.selection);
      if (setup) {
        const close = this.#dialogs.closeInputSurface;
        const dialog = this.#presenters.components.dialogs.loginDialog(componentRuntime(this.#terminal), setup.providerId, close, setup.providerName, setup.title);
        dialog.showInfo(setup.message, [], true);
        this.root.setInputSurface(dialog);
        this.#terminal.requestRender();
        return { outcome: "completed", diagnostic: null };
      }
    }
    const selected = openWorkflowSelector(request, this.selectors);
    if (selected !== undefined) return selected;
    if (request.command === "reload") {
      const blocked = this.backend.workflows.reloadBlockedResult();
      if (blocked) {
        this.root.workflow.appendResult(blocked);
        this.#terminal.requestRender();
        return workflowAdapterResult(blocked);
      }
      this.root.resetExtensionUi();
    }
    const shareDialog = request.command === "share"
      ? await import("./share-operation.js")
      : undefined;
    const shareSurface = shareDialog === undefined ? undefined
      : await this.#presenters.components.dialogs.shareProgress(componentRuntime(this.#terminal), "Creating gist…", this.#customViewport ? "dialog" : "loader");
    const operationSurface = shareSurface ?? (request.command === "reload" ? this.#presenters.components.info.reloadBox() : undefined);
    const now = this.#reloadPresentation?.now ?? Date.now;
    const shownAt = now();
    if (operationSurface) {
      this.root.setInputSurface(operationSurface);
      this.#terminal.requestRender();
    }
    let result: OwnedUiWorkflowResult;
    try {
      result = await this.backend.workflows.executeWorkflow(shareSurface === undefined ? request : {
        ...request,
        signal: shareSurface.signal,
        onProgress: message => { shareSurface.setMessage?.(message); this.#terminal.requestRender(); },
      });
    } finally {
      if (operationSurface) {
        // Rationale: a near-instant reload would flash the box for a frame or skip it entirely; holding it
        // briefly keeps the reload legible regardless of how fast the resources actually load.
        if (request.command === "reload") await this.#holdReloadSurface(now() - shownAt);
        this.root.setInputSurface(null);
        this.#terminal.requestRender();
      }
    }
    if (copyGeneration !== undefined && (this.#disposed || copyGeneration !== this.backend.identity.sessionBindingGeneration)) {
      return workflowAdapterResult({ command: "copy", outcome: "cancelled", message: "" });
    }
    if (result.outcome === "requires-selection" && request.command === "model") {
      if (result.messages !== undefined) {
        for (const message of result.messages) this.root.workflow.appendMessage(message);
      }
      this.selectors.showModelSelector((result.detail ?? request.argument.trim()) || undefined);
      return { outcome: "completed", diagnostic: null };
    }
    if (result.outcome === "requires-selection" && result.cwdRecovery !== undefined && (request.command === "resume" || request.command === "import")) {
      return this.runWorkflow(await selectSessionCwdRecovery(request, result, this.#extensionBridge.context));
    }
    if (result.outcome === "requires-confirmation" && request.command === "import") {
      const confirmed = await this.#extensionBridge.context.confirm("Import session", result.message);
      return this.runWorkflow({ ...request, confirmed: confirmed === true });
    }
    if (result.outcome === "requires-selection" || result.outcome === "requires-confirmation") {
      this.root.workflow.appendResult({ command: request.command, outcome: "failed", message: `Owned controller missing for ${request.command}` });
      this.#terminal.requestRender();
      return { outcome: "failed", diagnostic: `Owned controller missing for ${request.command}` };
    }
    if (request.command === "reload" && result.outcome === "completed") {
      this.root.resetWorkflowPresentation();
      this.root.editor.reloadKeybindings();
      this.#installAutocompleteCommands();
    }
    if (request.command === "tree" && result.outcome === "completed") {
      if (result.detail && !this.root.editor.getText().trim()) this.root.editor.setText(result.detail);
      this.root.viewport.resumeFollowing();
    }
    if (shareDialog !== undefined && this.#customViewport && result.outcome === "completed" && result.detail !== undefined) {
      this.root.workflow.appendStatus(shareDialog.renderShellShareResult(result.message, result.detail, this.#presenters.theme.current(), url => this.#presenters.components.text.hyperlink(url)));
    } else {
      this.root.workflow.appendResult(result);
    }
    this.#terminal.requestRender();
    return workflowAdapterResult(result);
  }

  async #holdReloadSurface(visibleMs: number): Promise<void> {
    const minVisibleMs = this.#reloadPresentation?.minVisibleMs ?? RELOAD_SURFACE_MIN_VISIBLE_MS;
    const remaining = minVisibleMs - visibleMs;
    if (remaining <= 0 || this.#disposed) return;
    const sleep = this.#reloadPresentation?.sleep ?? ((ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)));
    await sleep(remaining);
  }

  // Invariant: bare A1 routes `models`; the comparison profile keeps the pinned `model`/`scoped-models` pair. Hidden routes are shared.
  // Invariant: one teardown per presenter, starting on a microtask so never inside the event listener that
  // requested it. Callers during the teardown share its outcome; a later call finds it done. Closing the
  // terminal host's last presenter ends the terminal.
  dispose(): Promise<void> {
    if (this.#disposePromise !== undefined) return this.#disposePromise;
    if (this.#disposed) return Promise.resolve();
    this.#disposed = true;
    const pending = Promise.resolve().then(() => this.#host.close(this));
    this.#disposePromise = pending;
    const clear = () => { if (this.#disposePromise === pending) this.#disposePromise = undefined; };
    void pending.then(clear, clear);
    return pending;
  }

  release(terminal: { readonly mode: "regular" | "fullscreen"; readonly columns: number }): OwnedUiPresenterRelease {
    if (this.#released !== undefined) return { exitText: "", failures: [], settle: async () => [] };
    this.#disposed = true;
    this.#terminalPresentation.nameReveal.stop();
    const failures: unknown[] = [];
    const attempt = (action: () => void) => { try { action(); } catch (error) { failures.push(error); } };
    // Invariant: events stop first, so nothing re-enters the view during history close, outro, or restoration.
    attempt(() => this.#unsubscribe());
    this.#copyIntentSequence += 1;
    this.#clipboard.dispose();
    this.#submission.cancelWaiting();
    let pasteCleanup = Promise.resolve();
    let historyCleanup = Promise.resolve(true);
    attempt(() => { historyCleanup = this.#history?.close() ?? Promise.resolve(true); });
    attempt(() => { pasteCleanup = this.root.disposePendingPastes(); });
    attempt(() => this.root.viewport.clearPointerState());
    attempt(() => this.#streamPresentation.dispose());
    attempt(() => this.#promptSuggestions?.dispose());
    attempt(() => this.#unbindShellSettings());
    let exitText = "";
    attempt(() => {
      exitText = composeExitText({
        terminalMode: terminal.mode,
        customViewport: this.#customViewport,
        exitMode: this.backend.identity.disposed ? this.#fullscreenExitOutput : this.backend.settings.snapshot().fullscreenExitOutput,
        resume: this.backend.identity.currentSessionResumeMetadata(),
        transcript: () => this.root.transcript.exitTranscript(terminal.columns),
      });
    });
    attempt(() => this.#unbindClipboardWriter());
    attempt(() => this.#unbindSessionSettings());
    attempt(() => this.backend.workflows.setWorkflowInteractionHost(DETACHED_WORKFLOW_INTERACTION));
    this.#concerns.dispose(attempt);
    attempt(() => this.#extensionBridge.dispose());
    attempt(() => this.#programStatus.clear());
    // Invariant: the host settles a presenter only once the terminal is restored, so these never stall it.
    const settle = async (): Promise<readonly unknown[]> => {
      const settled: unknown[] = [];
      try { this.root.dispose(); } catch (error) { settled.push(error); }
      await historyCleanup.catch(() => false); // Security: background durability outcomes never enter terminal output.
      await boundedCleanup(() => pasteCleanup).catch(error => settled.push(error));
      await boundedCleanup(() => this.backend.extensions.unbindExtensionUi()).catch(error => settled.push(error));
      return settled;
    };
    this.#released = { exitText, failures, settle };
    return this.#released;
  }

  // Invariant: incremental block updates notify listeners with the same complete view contract.
  #syncBlock(block: OwnedUiSessionViewModel["transcript"][number]): OwnedUiSessionViewModel {
    this.root.transcript.apply(block);
    if (this.#customViewport && block.status === "live" && isCoalescedStreamBlock(block.kind)) {
      this.#streamPresentation.request();
    } else if (this.#streamPresentation.pending) {
      this.#streamPresentation.flush();
    } else {
      this.#streamPresentation.presentImmediate();
    }
    const view = this.view();
    return view;
  }

  // Rationale: extensions reach the shell only through this bridge; every surface they draw lands in the root.
  #createExtensionBridge(): OwnedUiShellExtensionUiBridge {
    return this.#presenters.components.dialogs.extensionUiBridge({
      runtime: componentRuntime(this.#terminal),
      agentDir: this.backend.identity.agentDir,
      onCopyText: (text, cut) => {
        const delivery = this.#clipboard.copyText(text);
        if (delivery !== undefined) this.#trackCopy(delivery, cut ? undefined : text.length);
      },
      readClipboardContent: signal => this.#clipboard.readContent(signal),
      setInputSurface: component => this.root.setInputSurface(component, true, "opaque"),
      setProgramStatusBlocked: status => this.#programStatus.setBlocked("extension-dialog", status),
      showOverlay: (component, overlayOptions) => this.#terminal.showOverlay(component, overlayOptions),
      listenInput: handler => this.#terminal.addInputListener(handler),
      replaceWidget: (key, component, placement) => this.root.setExtensionWidget(key, component, placement),
      replaceHeader: component => this.root.setExtensionHeader(component),
      replaceFooter: component => this.root.setExtensionFooter(component),
      setStatus: (key, text) => this.root.setExtensionStatus(key, text),
      setWorking: (message, visible) => this.root.setExtensionWorking(message, visible),
      notify: (message, type) => this.root.addExtensionNotification(message, type),
      setTitle: title => this.#terminal.setTitle(title),
      getEditorText: () => this.root.editor.getText(),
      setEditorText: text => this.root.editor.setText(text),
      pasteToEditor: text => this.root.editor.insertText(text),
      addAutocompleteProvider: factory => this.root.editor.addAutocompleteProvider(factory),
      setCustomEditor: component => this.root.setInputSurface(component, true, "opaque"),
      getFooterData: () => this.root.extensionFooterData(),
      getToolsExpanded: () => this.root.toolsExpanded,
      setToolsExpanded: expanded => this.root.setToolsExpanded(expanded),
    });
  }

  #createSelectors(presenters: OwnedUiSessionShellOptions["presenters"]): SessionSelectors {
    return new SessionSelectors({
      root: this.root,
      terminal: this.#terminal,
      dialogs: this.#dialogs,
      presenters,
      backend: this.backend,
      customViewport: this.#customViewport,
      disposed: () => this.#disposed,
      runWorkflow: request => this.runWorkflow(request),
      sendSlashPrompt: (text, typed) => this.#submission.sendSlashPrompt(text, typed),
      reportError: () => this.#submission.reportError(),
      input: (title, placeholder, inputOptions) => this.#extensionBridge.input(title, placeholder, inputOptions),
      shutdown: () => { void this.shutdown(); },
    });
  }

  #createHistory(promptHistory: OwnedUiShellHistoryOptions): SessionPromptHistory {
    return new SessionPromptHistory(promptHistory, {
      editor: this.root.editor,
      usesDefaultInputSurface: () => this.root.usesDefaultInputSurface(),
      rehydrate: (text, resolveImage) => this.root.promptChips.rehydrateHistoryText(text, resolveImage),
      requestRender: () => this.#terminal.requestRender(),
      transcript: () => this.view().transcript,
      currentHistorySessionId: () => this.backend.identity.currentHistorySessionId(),
    });
  }

  #createSubmission(cwd: string): PromptSubmission {
    return new PromptSubmission({
      backend: this.backend,
      root: this.root,
      terminal: this.#terminal,
      cwd, statusText: this.#presenters.components.info.statusText,
      promptHistory: () => this.#history?.controller ?? null,
      imageSidecar: () => this.#history?.imageSidecar,
      disposed: () => this.#disposed,
      correlation: prefix => this.#correlation(prefix),
      lifecycle: () => this.view().lifecycle,
      currentSessionFile: () => currentSessionFile(this.backend),
      slashCommand: text => this.#slashCommand(text),
      invalidateSuggestions: () => this.#promptSuggestions?.invalidate(),
    });
  }

  // Invariant: the order is the reset order on session replacement; copy intent before pastes before the input surface.
  #createConcerns(): SessionConcerns {
    return new SessionConcerns([
      { onSessionReplaced: () => { this.#copyIntentSequence += 1; this.#clipboard.reset(); } },
      this.#submission,
      { onSessionReplaced: () => this.root.resetPendingPastes() },
      { onSessionReplaced: () => this.#promptSuggestions?.invalidate() },
      { onSessionReplaced: () => { this.#sessionGeneration = this.backend.identity.sessionGeneration; this.#programStatus.reset(); } },
      { onSessionReplaced: () => this.#rebindTranscript() },
      this.#login,
      { onSessionReplaced: () => this.#extensionBridge.reset() },
      // Invariant: a replaced session takes its transient viewport and owned-route state with it.
      { onSessionReplaced: () => this.root.viewport.reset() },
      this.#dialogs,
      { onSessionReplaced: () => this.root.setInputSurface(null) },
      { onSessionReplaced: () => this.root.resetExtensionUi() },
      { onSessionReplaced: () => this.root.resetWorkflowPresentation() },
    ]);
  }

  // Invariant: delivery recovery does not replace a store; conversation or live scope changes can.
  #rebindTranscript(scope?: "unique" | "shared"): void {
    const replaced = this.#sessionBindingGeneration !== this.backend.identity.sessionBindingGeneration;
    if (!replaced && scope === undefined) return;
    if (replaced) {
      this.#sessionBindingGeneration = this.backend.identity.sessionBindingGeneration;
      this.root.transcript.reset();
    }
    this.#history?.rebind(replaced, scope);
  }

  #syncView(): OwnedUiSessionViewModel {
    this.#streamPresentation.noteImmediatePresentation();
    const view = this.view();
    if (this.backend.identity.sessionGeneration !== this.#sessionGeneration) this.#concerns.replaceSession();
    this.root.update(view);
    this.#terminalPresentation.syncTitle(view);
    this.#dialogs.syncBackend(view.dialog);
    this.#presentStartupTrustWarning(view);
    this.#terminal.requestRender();
    return view;
  }

  // Rationale: a cancelled or failed trust choice explains the restricted session where the
  // user will next type, rather than leaving a lone warning at the top of an empty viewport.
  #presentStartupTrustWarning(view: OwnedUiSessionViewModel): void {
    if (this.#startupTrustHandled || !this.#customViewport) return;
    const diagnostic = view.diagnostics.find(candidate => candidate.code === "project-trust");
    if (diagnostic === undefined || !this.#terminal.running) return;
    this.#startupTrustHandled = true;
    this.root.workflow.appendMessage({ kind: "warning", message: diagnostic.message });
  }

  openOwnedRoute(route: string): void {
    if (this.#disposed) return;
    // Invariant: a route requested before the runtime runs is retained, latest wins, and presented
    // through the startup-route path once started.
    if (!this.#terminal.running) {
      this.#dialogs.retainStartupRoute(route);
      return;
    }
    const result = this.#dialogs.openRoute(route);
    if (result.outcome !== "completed" && result.diagnostic !== null) {
      this.root.workflow.appendMessage({ kind: "warning", message: result.diagnostic });
    }
  }

  hotkeysPresentation(): OwnedUiShellHotkeysPresentation {
    return this.root.hotkeysPresentation();
  }

  async #slashCommand(text: string): Promise<OwnedUiCommandResult> {
    const body = text.slice(1).trim();
    const separator = body.search(/\s/);
    const name = separator < 0 ? body : body.slice(0, separator);
    const argument = separator < 0 ? "" : body.slice(separator + 1).trimStart();
    const applicationOnly = this.#customViewport && (name === "settings" || name === "changelog" || name === "hotkeys");
    if (!applicationOnly && this.#dialogs.claimsRoute(name)) return this.#dialogs.openRoute(name);
    if (isWorkflowRoute(this.#presenters, this.backend, name)) return this.runWorkflow({ command: name, argument });
    if (this.#skillsCollapsed()) {
      if (name === this.#presenters.components.skills.commandName) return this.#runSkillsCommand(text, argument);
      const rewritten = this.#presenters.components.skills.rewriteTunnelSubmission(text);
      if (rewritten !== text) return this.#submission.sendSlashPrompt(rewritten, text);
    }
    // Compatibility: unknown slash input, prompt templates, skills, and extension commands remain Pi prompt input.
    return this.#submission.sendSlashPrompt(text);
  }

  #installAutocompleteCommands(): void {
    this.root.editor.setAutocompleteCommands(this.backend.workflows.workflowAutocompleteCommands());
    this.#installedCommandSignature = this.#commandListSignature();
  }

  #commandListSignature(): string {
    return JSON.stringify([this.#skills?.presentation() ?? "expand", this.backend.identity.disposed ? [] : this.backend.workflows.workflowAutocompleteCommands().map(command => command.name)]);
  }

  // Invariant: collapse applies only while the engine registers skill commands; otherwise there is nothing to collapse.
  #skillsCollapsed(): boolean {
    return this.#skills !== null && this.#skills.presentation() === "collapse"
      && !this.backend.identity.disposed && this.backend.settings.snapshot().enableSkillCommands;
  }

  #skillSummaries(): readonly OwnedUiShellSkillSummary[] {
    return this.#presenters.components.skills.fromCommands(this.backend.workflows.workflowAutocompleteCommands());
  }

  // Protocol: bare "/skills" opens the dialog, "/skills <name> [args]" applies directly, and an unknown name is a command outcome.
  async #runSkillsCommand(text: string, argument: string): Promise<OwnedUiCommandResult> {
    const skills = this.#skillSummaries();
    const trimmed = argument.trim();
    if (trimmed.length === 0) {
      await this.selectors.showSkillsSelector(skills);
      return { outcome: "completed", diagnostic: null };
    }
    const separator = trimmed.search(/\s/u);
    const token = separator < 0 ? trimmed : trimmed.slice(0, separator);
    const skill = this.#presenters.components.skills.findByArgument(skills, token);
    if (skill === undefined) {
      const message = "Unknown skill: " + token;
      this.root.workflow.appendMessage({ kind: "error", message });
      this.#terminal.requestRender();
      return { outcome: "failed", diagnostic: message };
    }
    return this.#submission.sendSlashPrompt(this.#presenters.components.skills.prompt(skill.name, separator < 0 ? "" : trimmed.slice(separator + 1)), text);
  }

  #simple(type: "abort"): OwnedUiCommand {
    return { type, correlationId: this.#correlation(type), sessionId: this.backend.identity.sessionId };
  }

  #correlation(prefix: string): string {
    this.#sequence += 1;
    return `pi-shell-${prefix}-${this.#sequence}`;
  }
}

/**
 * One session on a terminal of its own: a terminal host with this presenter attached. Disposing it ends the
 * terminal, as quitting the single-session product does.
 */
export class OwnedUiSessionShell extends OwnedUiSessionPresenter {
  constructor(options: OwnedUiSessionShellOptions) {
    const host = new OwnedUiTerminalHost(sessionTerminalHostOptions(options));
    try {
      super(host, options);
    } catch (error) {
      void host.dispose().catch(() => {});
      throw error;
    }
    host.attach(this);
  }

  get runtime(): TerminalRuntimePort {
    return this.terminalHost.runtime;
  }

  damagePresentationDecision(): TerminalDamageDecision | null {
    return this.terminalHost.damagePresentationDecision;
  }
}

function currentSessionFile(backend: OwnedUiSessionBackend): string | null {
  const direct = backend.identity.currentSessionFile?.();
  if (direct !== undefined && direct !== null) return direct;
  const resume = backend.identity.currentSessionResumeMetadata();
  return resume === null ? null : `${resume.sessionDir}/${resume.sessionId}`;
}

function isWorkflowRoute(presenters: OwnedUiSessionShellOptions["presenters"], backend: OwnedUiSessionBackend, value: string): value is OwnedUiWorkflowRoute {
  return (presenters.components.workflows.commandNames(backend.settings.productMode) as readonly string[]).includes(value)
    || (OWNED_UI_HIDDEN_COMMAND_NAMES as readonly string[]).includes(value);
}

function isCoalescedStreamBlock(kind: OwnedUiSessionViewModel["transcript"][number]["kind"]): boolean {
  return kind === "assistant" || kind === "thinking" || kind === "tool-call" || kind === "tool-result";
}

function copyCharacters(snapshot: SelectionCopySnapshot): number | undefined {
  if (snapshot.literal !== true) return snapshot.sourceUnits;
  let count = Math.max(0, snapshot.rows.length - 1), hasContent = false;
  for (const { text } of snapshot.rows) {
    count += text.length;
    hasContent ||= /\S/u.test(text);
  }
  return hasContent ? count : undefined;
}

function workflowAdapterResult(result: OwnedUiWorkflowResult): OwnedUiCommandResult {
  if (result.outcome === "completed") return { outcome: "completed", diagnostic: null };
  if (result.outcome === "failed") return { outcome: "failed", diagnostic: result.message };
  return { outcome: "rejected", diagnostic: result.message };
}

const RELOAD_SURFACE_MIN_VISIBLE_MS = 400;
