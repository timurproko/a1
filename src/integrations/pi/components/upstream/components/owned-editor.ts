/**
 * Provenance: @earendil-works/pi-coding-agent 1.10.0 (MIT), commit 23b38e60d3506a7fefc2b31db65e680f4d7a8350,
 * packages/coding-agent/src/modes/interactive/components/custom-editor.ts.
 * Modifications: A1-owned class name and synchronized A1 keybinding contract replace the nominal
 * private upstream keybinding constructor dependency; bare A1 injects the shared Settings/agent input
 * frame and full-height gutters around an unpadded editor body, configurable empty-input placeholder
 * branch, transient contextual-suggestion branch, and explicit body geometry for selection and
 * above-prompt autocomplete with a one-cell outer gutter. Typed border adapters retain full-width
 * history and scroll annotations independently of body gutters. Bare A1 also clears a sole top-level
 * slash-command search on Escape and completes a selected or exact completed tunnel command with `:`
 * and reopens the menu on its tunnel rows, and synchronously retains then refreshes an exact top-level
 * command menu after Tab applies its row.
 * Deviations: owned-shared-input-frame, above-prompt-autocomplete-placement,
 * clear-command-search-on-escape, command-tunnel-colon-completion, keep-command-menu-open-after-tab.
 */
import {
  CURSOR_MARKER,
  Editor,
  visibleWidth,
  wrapTextWithAnsi,
  type EditorOptions,
  type EditorTheme,
  type TUI,
} from "@earendil-works/pi-tui";
import type { AppKeybinding, KeybindingsManager } from "../adjacent/core/keybindings.js";
import type { EditorSurface } from "../../editor-interaction.js";
import type { PiShellPromptInputPresentation } from "../../prompt-input-port.js";

const PROMPT_GRAPHEMES = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export interface OwnedEditorOptions extends EditorOptions {
  readonly persistentHistory?: boolean;
  readonly styleHistoryLabel?: (text: string) => string;
  readonly inputPresentation?: PiShellPromptInputPresentation;
  readonly styleSuggestion?: (text: string) => string;
  readonly styleSuggestionCaret?: (text: string) => string;
  /** Non-accepting empty-input guidance rendered through the shared suggestion presentation. */
  readonly placeholder?: string;
  readonly terminalRows?: () => number;
  /** Reuses the editor's established atomic-aware visual layout when available. */
  readonly getVisualLineCount?: (width: number) => number | undefined;
  /** Bare-A1 exception: Escape on a sole top-level slash-command search also clears the prompt. */
  readonly clearCommandSearchOnEscape?: boolean;
  /**
   * Bare-A1 exception: the slash commands that own a `:` tunnel. Typing `:` while one of them is
   * the selected row of a sole top-level search completes to `/<command>:` and reopens the menu.
   */
  readonly commandTunnels?: () => readonly string[];
}

export interface ShellEditorInstance extends EditorSurface {
  readonly actionHandlers: Map<AppKeybinding, () => void>;
  onEscape?: () => void;
  onCtrlD?: () => void;
  onPasteImage?: () => void;
  onExtensionShortcut?: (data: string) => boolean;
  onPromptSuggestionAccepted?: (text: string) => void;
  /** Border-inclusive body height from the most recent render, excluding autocomplete. */
  getRenderedBodyRowCount(): number;
  setPromptSuggestion(text: string | null): void;
  canPresentPromptSuggestion(): boolean;
  onAction(action: AppKeybinding, handler: () => void): void;
}

interface FramedEditorSurface extends EditorSurface {
  confirmAutocomplete(): "none" | "applied" | "submit";
  renderInputBorder(edge: "top" | "bottom", width: number, hiddenLineCount: number): string;
}

type EditorConstructor = new (tui: TUI, theme: EditorTheme, options?: EditorOptions) => FramedEditorSurface;
type ShellEditorConstructor = new (tui: TUI, theme: EditorTheme, keybindings: KeybindingsManager, options?: OwnedEditorOptions) => ShellEditorInstance;

export function createOwnedEditorClass(Base: EditorConstructor): ShellEditorConstructor {
return class extends Base {
  readonly actionHandlers = new Map<AppKeybinding, () => void>();
  onEscape?: () => void;
  onCtrlD?: () => void;
  onPasteImage?: () => void;
  onExtensionShortcut?: (data: string) => boolean;
  onPromptSuggestionAccepted?: (text: string) => void;
  #promptSuggestion: string | null = null;
  readonly #inputPresentation: PiShellPromptInputPresentation | undefined;
  readonly #styleSuggestion: (text: string) => string;
  readonly #styleSuggestionCaret: (text: string) => string;
  readonly #placeholder: string | null;
  readonly #terminalRows: () => number;
  readonly #getVisualLineCount: ((width: number) => number | undefined) | undefined;
  readonly #clearCommandSearchOnEscape: boolean;
  readonly #commandTunnels: () => readonly string[];
  #renderedBodyRowCount = 0;
  #frameWidth = 0;
  #presentationPaddingX: number;
  readonly #requestRender: () => void;

  private readonly keybindings: KeybindingsManager;
  constructor(tui: TUI, theme: EditorTheme, keybindings: KeybindingsManager, options: OwnedEditorOptions = {}) {
    super(tui, theme, options.inputPresentation === undefined ? options : { ...options, paddingX: 0 });
    this.keybindings = keybindings;
    this.#inputPresentation = options.inputPresentation;
    this.#presentationPaddingX = normalizedPadding(options.paddingX ?? 0);
    this.#requestRender = () => tui.requestRender();
    this.#styleSuggestion = options.styleSuggestion ?? (text => text);
    this.#styleSuggestionCaret = options.styleSuggestionCaret ?? (text => `\u001b[7m${text}\u001b[27m`);
    this.#placeholder = options.placeholder ?? null;
    this.#terminalRows = options.terminalRows ?? (() => 24);
    this.#getVisualLineCount = options.getVisualLineCount;
    this.#clearCommandSearchOnEscape = options.clearCommandSearchOnEscape === true;
    this.#commandTunnels = options.commandTunnels ?? (() => []);
  }

  override getPaddingX(): number {
    return this.#inputPresentation === undefined ? super.getPaddingX() : this.#presentationPaddingX;
  }

  override setPaddingX(padding: number): void {
    if (this.#inputPresentation === undefined) { super.setPaddingX(padding); return; }
    const next = normalizedPadding(padding);
    if (next === this.#presentationPaddingX) return;
    this.#presentationPaddingX = next;
    this.#requestRender();
  }

  getRenderedBodyRowCount(): number { return this.#renderedBodyRowCount; }

  setPromptSuggestion(text: string | null): void {
    this.#promptSuggestion = text;
  }

  canPresentPromptSuggestion(): boolean {
    return this.#inputPresentation !== undefined
      && this.focused
      && !this.disableSubmit
      && this.getText().length === 0
      && !this.isShowingAutocomplete();
  }

  /** True when autocomplete is searching one space-free slash command that is the editor's only content. */
  isTopLevelCommandSearch(): boolean {
    if (!this.isShowingAutocomplete()) return false;
    const text = this.getText();
    if (!/^\/\S*$/.test(text)) return false;
    const cursor = this.getCursor();
    return cursor.line === 0 && cursor.col === text.length;
  }

  override render(width: number): string[] {
    this.#frameWidth = width;
    if (this.#inputPresentation === undefined) {
      const rows = super.render(width);
      this.#renderedBodyRowCount = this.#getVisualLineCount === undefined ? rows.length : this.#measureBodyRows(width);
      return rows;
    }
    if (this.#promptSuggestion !== null && this.canPresentPromptSuggestion()) {
      const rows = this.#renderSuggestion(width, this.#promptSuggestion);
      this.#renderedBodyRowCount = rows.length;
      return rows;
    }
    if (this.#placeholder !== null && this.focused && this.getText().length === 0 && !this.isShowingAutocomplete()) {
      const rows = this.#renderSuggestion(width, this.#placeholder);
      this.#renderedBodyRowCount = rows.length;
      return rows;
    }
    return this.#renderPrefixedEditor(width);
  }

  onAction(action: AppKeybinding, handler: () => void): void { this.actionHandlers.set(action, handler); }

  handleInput(data: string): void {
    if (this.onExtensionShortcut?.(data)) return;
    const tabbedCommand = this.keybindings.matches(data, "tui.input.tab") && this.isTopLevelCommandSearch()
      ? retainedAutocomplete(this)
      : undefined;
    if (data === ":" && this.#completeCommandTunnel()) return;
    if (this.#promptSuggestion !== null
      && !this.isShowingAutocomplete()
      && this.canPresentPromptSuggestion()
      && this.keybindings.matches(data, "tui.input.submit")) {
      return;
    }
    if (this.#promptSuggestion !== null
      && !this.isShowingAutocomplete()
      && this.canPresentPromptSuggestion()
      && this.keybindings.matches(data, "tui.input.tab")) {
      const accepted = this.#promptSuggestion;
      this.#promptSuggestion = null;
      super.setText(accepted);
      this.onPromptSuggestionAccepted?.(accepted);
      return;
    }
    // Selection page keys move an open autocomplete menu before app actions run.
    // This lets users bind Ctrl+V even though it pastes images by default.
    if (this.isShowingAutocomplete()
      && (this.keybindings.matches(data, "tui.select.pageUp") || this.keybindings.matches(data, "tui.select.pageDown"))) {
      super.handleInput(data);
      return;
    }
    if (this.keybindings.matches(data, "app.clipboard.pasteImage")) { this.onPasteImage?.(); return; }
    if (this.keybindings.matches(data, "app.interrupt")) {
      if (!this.isShowingAutocomplete()) {
        const handler = this.onEscape ?? this.actionHandlers.get("app.interrupt");
        if (handler) { handler(); return; }
      } else if (this.#clearCommandSearchOnEscape && this.isTopLevelCommandSearch()) {
        // Escape on a bare slash-command search restores the empty prompt instead of only closing the menu.
        this.setText("");
        return;
      }
      super.handleInput(data);
      return;
    }
    if (this.keybindings.matches(data, "app.exit") && this.getText().length === 0) {
      const handler = this.onCtrlD ?? this.actionHandlers.get("app.exit");
      if (handler) handler();
      return;
    }
    if (this.keybindings.matches(data, "tui.editor.historyPrevious") || this.keybindings.matches(data, "tui.editor.historyNext")) {
      super.handleInput(data);
      return;
    }
    const followUpHandler = this.actionHandlers.get("app.message.followUp");
    if (followUpHandler && this.keybindings.matches(data, "app.message.followUp")) {
      if (this.confirmAutocomplete() === "applied") return;
      followUpHandler();
      return;
    }
    for (const [action, handler] of this.actionHandlers) {
      if (action !== "app.interrupt" && action !== "app.exit" && action !== "app.message.followUp" && this.keybindings.matches(data, action)) { handler(); return; }
    }
    super.handleInput(data);
    if (tabbedCommand !== undefined) this.#retainCompletedCommandMenu(tabbedCommand);
  }

  /** Keep the current menu visible while refreshing it for the exact completed command. */
  #retainCompletedCommandMenu(completion: RetainedAutocomplete): void {
    const text = this.getText();
    const cursor = this.getCursor();
    if (text !== `/${completion.value}` || cursor.line !== 0 || cursor.col !== text.length) return;
    Reflect.set(this, "autocompleteList", completion.list);
    Reflect.set(this, "autocompleteState", completion.state);
    Reflect.set(this, "autocompletePrefix", text);
    triggerAutocomplete(this);
  }

  /**
   * Complete either a selected tunnel row or an exact command left by Tab to `/<command>:` and
   * reopen the menu on the tunnel rows. Public setText records the undo snapshot; every other colon
   * stays ordinary text.
   */
  #completeCommandTunnel(): boolean {
    const tunnels = this.#commandTunnels();
    let command: string | undefined;
    if (this.isTopLevelCommandSearch()) {
      const selected = selectedAutocompleteValue(this);
      if (selected !== undefined && tunnels.includes(selected)) command = selected;
    } else if (!this.isShowingAutocomplete()) {
      const text = this.getText();
      const cursor = this.getCursor();
      command = tunnels.find(candidate => text === `/${candidate}` && cursor.line === 0 && cursor.col === text.length);
    }
    if (command === undefined) return false;
    this.setText(`/${command}:`);
    triggerAutocomplete(this);
    return true;
  }

  #renderSuggestion(width: number, suggestion: string): string[] {
    const presentation = this.#inputPresentation!;
    const { contentWidth, layoutWidth } = presentation.geometry(width, this.getPaddingX());
    const chunks = wrapTextWithAnsi(suggestion, layoutWidth).map(text => ({ text }));
    const maxVisible = Math.max(5, Math.floor(this.#terminalRows() * 0.3));
    const visible = chunks.slice(0, maxVisible);
    const rows = visible.map((chunk, index) => {
      let content: string;
      if (index === 0) {
        const first = [...PROMPT_GRAPHEMES.segment(chunk.text)][0]?.segment ?? " ";
        const remaining = chunk.text.slice(first === " " && chunk.text.length === 0 ? 0 : first.length);
        const marker = this.focused ? CURSOR_MARKER : "";
        content = `${marker}${this.#styleSuggestionCaret(first)}${this.#styleSuggestion(remaining)}`;
      } else {
        content = this.#styleSuggestion(chunk.text);
      }
      const plainWidth = visibleWidth(chunk.text);
      const padding = " ".repeat(Math.max(0, contentWidth - plainWidth));
      return `${content}${padding}`;
    });
    return presentation.render(width, () => ({ rows }), true, this.getPaddingX());
  }

  #renderPrefixedEditor(width: number): string[] {
    return this.#inputPresentation!.render(width, innerWidth => {
      const rows = super.render(innerWidth);
      this.#renderedBodyRowCount = this.#measureBodyRows(innerWidth, 0);
      const bottomBorder = this.#renderedBodyRowCount - 1;
      return {
        rows: rows.slice(1, bottomBorder),
        topRule: rows[0],
        bottomRule: rows[bottomBorder],
        after: rows.slice(bottomBorder + 1),
        // Compatibility: autocomplete's outer marker shares the one-cell input/status gutter.
        afterIndent: 1,
      };
    }, true, this.getPaddingX());
  }

  // Compatibility: body gutters must not shrink history/scroll annotations or move
  // their centered full-frame cues. Each base adapter supplies typed border rendering.
  protected renderTopBorder(width: number, hiddenLineCount: number): string {
    return super.renderInputBorder("top", this.#inputPresentation === undefined ? width : this.#frameWidth, hiddenLineCount);
  }

  protected renderBottomBorder(width: number, hiddenLineCount: number): string {
    return super.renderInputBorder("bottom", this.#inputPresentation === undefined ? width : this.#frameWidth, hiddenLineCount);
  }

  #measureBodyRows(width: number, requestedPadding = this.getPaddingX()): number {
    const padding = Math.min(requestedPadding, Math.max(0, Math.floor((width - 1) / 2)));
    const contentWidth = Math.max(1, width - padding * 2);
    const layoutWidth = Math.max(1, contentWidth - (padding ? 0 : 1));
    // Invariant: split by editor layout, never by styled border or completion text.
    const lineCount = this.#getVisualLineCount?.(layoutWidth)
      ?? this.getLines().reduce((count, line) => count + wrapTextWithAnsi(line, layoutWidth).length, 0);
    return Math.min(Math.max(1, lineCount), Math.max(5, Math.floor(this.#terminalRows() * 0.3))) + 2;
  }
};
}

function normalizedPadding(padding: number): number {
  return Number.isFinite(padding) ? Math.max(0, Math.floor(padding)) : 0;
}

class FramedEditor extends Editor {
  override confirmAutocomplete(): "none" | "applied" | "submit" {
    return super.confirmAutocomplete();
  }

  renderInputBorder(edge: "top" | "bottom", width: number, hiddenLineCount: number): string {
    return edge === "top" ? super.renderTopBorder(width, hiddenLineCount) : super.renderBottomBorder(width, hiddenLineCount);
  }
}

export class OwnedEditor extends createOwnedEditorClass(FramedEditor) {}

interface RetainedAutocomplete {
  readonly value: string;
  readonly list: object;
  readonly state: "regular" | "force";
}

/** Capture the active selected command list so exact Tab application can retain it synchronously. */
function retainedAutocomplete(editor: EditorSurface): RetainedAutocomplete | undefined {
  const value = selectedAutocompleteValue(editor);
  const list: unknown = Reflect.get(editor, "autocompleteList");
  const state: unknown = Reflect.get(editor, "autocompleteState");
  if (value === undefined || typeof list !== "object" || list === null || (state !== "regular" && state !== "force")) return undefined;
  return { value, list, state };
}

/** The value of the row the open autocomplete list highlights, read from either editor's list. */
function selectedAutocompleteValue(editor: EditorSurface): string | undefined {
  const list: unknown = Reflect.get(editor, "autocompleteList");
  if (typeof list !== "object" || list === null) return undefined;
  const getSelectedItem: unknown = Reflect.get(list, "getSelectedItem");
  if (typeof getSelectedItem !== "function") return undefined;
  const item: unknown = getSelectedItem.call(list);
  if (typeof item !== "object" || item === null) return undefined;
  const value: unknown = Reflect.get(item, "value");
  return typeof value === "string" ? value : undefined;
}

/** Request the slash-command menu for the current text, as typing a command character would. */
function triggerAutocomplete(editor: EditorSurface): void {
  const trigger: unknown = Reflect.get(editor, "tryTriggerAutocomplete");
  if (typeof trigger === "function") trigger.call(editor);
}
