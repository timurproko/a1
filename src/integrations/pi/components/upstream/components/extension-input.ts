/**
 * Provenance: @earendil-works/pi-coding-agent 1.12.0 (MIT), commit 145f6b3a1f9239e82e587ad60a17290227ae1b55,
 * packages/coding-agent/src/modes/interactive/components/extension-input.ts.
 * Modifications: Mechanical port: remap public imports, use ECMAScript private fields, route bare-A1
 * chrome through the shared shortcut and compact modal-frame components, and place an explicitly
 * prefilled input's caret at the end through the public pointer API; preserve timeout, focus,
 * submission, cancellation, and disposal behavior.
 * Deviations: owned-modal-shortcut-hints.
 */
import { DynamicBorder } from "@earendil-works/pi-coding-agent";
import { Container, getKeybindings, Input, Spacer, Text, type TUI } from "@earendil-works/pi-tui";
import { addPiModalHeader, adoptPiModalFrame } from "../../modal-frame.js";
import { DIALOG_CLOSE_SHORTCUT_HINT, paintPiBorder, piTheme, renderPiModalShortcutHints } from "../../theme.js";
import { CountdownTimer } from "./countdown-timer.js";

interface ExtensionInputOptions {
  readonly tui?: TUI;
  readonly timeout?: number;
  readonly description?: string;
  readonly initialValue?: string;
}

/** Bare-A1 extension text input using the common modal shortcut row. */
export class ExtensionInputComponent extends Container {
  readonly #input = new Input();
  readonly #onSubmit: (value: string) => void;
  readonly #onCancel: () => void;
  readonly #titleText: Text;
  readonly #baseTitle: string;
  readonly #countdown: CountdownTimer | undefined;
  #focused = false;

  get focused(): boolean { return this.#focused; }
  set focused(value: boolean) {
    this.#focused = value;
    this.#input.focused = value;
  }

  constructor(title: string, _placeholder: string | undefined, onSubmit: (value: string) => void, onCancel: () => void, opts?: ExtensionInputOptions) {
    super();
    this.#onSubmit = onSubmit;
    this.#onCancel = onCancel;
    this.#baseTitle = title;
    const theme = piTheme();
    this.#titleText = new Text(theme.fg("accent", theme.bold(title)), 0, 0);
    const header = addPiModalHeader(this, new DynamicBorder(paintPiBorder), this.#titleText);
    if (opts?.description) {
      this.addChild(new Spacer(1));
      this.addChild(new Text(theme.fg("text", opts.description), 0, 0));
    }
    this.addChild(new Spacer(1));
    this.#countdown = opts?.timeout !== undefined && opts.timeout > 0 && opts.tui !== undefined
      ? new CountdownTimer(opts.timeout, opts.tui, seconds => {
        const current = piTheme();
        this.#titleText.setText(current.fg("accent", current.bold(`${this.#baseTitle} (${seconds}s)`)));
      }, () => this.#onCancel())
      : undefined;
    if (opts?.initialValue !== undefined) {
      this.#input.setValue(opts.initialValue);
      // Pi's setter preserves the old cursor; a public end-of-input click establishes the baseline caret.
      this.#input.handleMouse({
        type: "press", button: "left", x: Number.MAX_SAFE_INTEGER, y: 0,
        screenX: 0, screenY: 0, width: 0, height: 1, shift: false, alt: false, ctrl: false,
      });
    }
    this.addChild(this.#input);
    this.addChild(new Spacer(1));
    const keys = getKeybindings();
    this.addChild(new Text(renderPiModalShortcutHints([
      { key: keys.getKeys("tui.select.confirm").join("/"), action: "submit" },
      DIALOG_CLOSE_SHORTCUT_HINT,
    ]), 0, 0));
    this.addChild(new DynamicBorder(paintPiBorder));
    adoptPiModalFrame(this, { topIndex: 0, bottomIndex: this.children.length - 1, header });
  }

  handleInput(keyData: string): void {
    const keys = getKeybindings();
    if (keys.matches(keyData, "tui.select.confirm") || keyData === "\n") this.#onSubmit(this.#input.getValue());
    else if (keys.matches(keyData, "tui.select.cancel")) this.#onCancel();
    else this.#input.handleInput(keyData);
  }

  dispose(): void {
    this.#countdown?.dispose();
  }
}
