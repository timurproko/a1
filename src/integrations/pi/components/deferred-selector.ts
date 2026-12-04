import type { PiShellSkillsSelectorOptions } from "./skills-dialog.js";
import type { OwnedUiShellComponentPort } from "../../../contracts/owned-ui/index.js";

/** Defers optional selector code while retaining focus, early input and cancellation. */
export function deferredSelector(load: () => Promise<OwnedUiShellComponentPort>, cancel: () => void,
  options: { readonly placeholder?: OwnedUiShellComponentPort; readonly deferInterrupt?: boolean; readonly cancelOnOutside?: boolean } = {},
): OwnedUiShellComponentPort {
  let delegate: OwnedUiShellComponentPort | undefined;
  let closed = false;
  let focused = false;
  let failure: string | undefined;
  let lastWidth: number | undefined;
  type Input = string | Parameters<NonNullable<OwnedUiShellComponentPort["handleLocalMouse"]>>[0];
  const pending: Input[] = [];
  const { promise: ready, resolve } = Promise.withResolvers<void>();
  const dispatch = (input: Input) => {
    if (closed) return;
    if (delegate) {
      if (typeof input === "string") delegate.handleInput?.(input);
      else delegate.handleLocalMouse?.(input);
    } else if (input === "\u001b" || input === "\u0003" && !options.deferInterrupt) cancel();
    else if (pending.length < 32) pending.push(input);
  };
  void load().then(component => {
    if (closed) { component.dispose?.(); return; }
    delegate = component;
    delegate.setFocused?.(focused);
    if (lastWidth !== undefined) delegate.render(lastWidth);
    pending.splice(0).forEach(dispatch);
  }).catch(() => { if (!closed) failure = "Selector unavailable — Esc close"; }).finally(resolve);
  return {
    ready,
    render: width => {
      if (closed) return [];
      lastWidth = width;
      return delegate?.render(width) ?? (failure === undefined ? options.placeholder?.render(width) ?? [] : [failure.slice(0, width)]);
    },
    invalidate: () => delegate?.invalidate(),
    handleInput: dispatch,
    handleLocalMouse: dispatch,
    clearMouseHover: () => delegate?.clearMouseHover?.(),
    ...(options.cancelOnOutside === false ? {} : { cancelDialog: cancel }),
    setFocused: value => { focused = value; delegate?.setFocused?.(value); options.placeholder?.setFocused?.(value); },
    dispose: () => {
      closed = true;
      pending.length = 0;
      // Concurrency: settle before fallible cleanup.
      resolve();
      delegate?.dispose?.();
      options.placeholder?.dispose?.();
    },
  };
}

/** Keeps Skills outside first-prompt loading. */
export function createPiShellSkillsSelector(options: PiShellSkillsSelectorOptions): OwnedUiShellComponentPort {
  return deferredSelector(() => import("./skills-dialog.js").then(module => module.createPiShellSkillsSelector(options)), options.onCancel);
}
