import type { OwnedUiShellComponentPort } from "../../../../src/contracts/owned-ui/index.js";
import { deferredSelector } from "../../../../src/integrations/pi/components/deferred-selector.js";
import { describe, expect, it, vi } from "vitest";

function pendingSelector(placeholder?: OwnedUiShellComponentPort) {
  const load = Promise.withResolvers<OwnedUiShellComponentPort>();
  const cancel = vi.fn();
  const selector = deferredSelector(() => load.promise, cancel, placeholder === undefined ? {} : { placeholder });
  const ready = vi.fn();
  void selector.ready!.then(ready);
  return { load, selector, ready, cancel };
}

async function flushPromises() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe("deferred selector readiness lifetime", () => {
  it("releases readiness on disposal without waiting for the optional module", async () => {
    const { selector, ready, load } = pendingSelector();
    await flushPromises();
    expect(ready).not.toHaveBeenCalled();
    selector.dispose!();
    await flushPromises();
    expect(ready).toHaveBeenCalledOnce();
    expect(selector.render(80)).toEqual([]);
    // Invariant: readiness must settle while the module is still pending, not because this cleanup resolves it.
    load.resolve({ render: () => [], invalidate() {} });
    await flushPromises();
    expect(ready).toHaveBeenCalledOnce();
  });

  it("disposes a late delegate without replaying queued input, focus or rendering", async () => {
    const placeholder = { render: vi.fn(() => ["loading"]), invalidate() {}, dispose: vi.fn() };
    const { selector, ready, load } = pendingSelector(placeholder);
    selector.setFocused?.(true);
    selector.handleInput?.("queued");
    selector.handleLocalMouse?.({ kind: "press", button: 0, column: 1, row: 1 });
    expect(selector.render(80)).toEqual(["loading"]);
    selector.dispose!();
    await flushPromises();
    expect(ready).toHaveBeenCalledOnce();
    expect(placeholder.dispose).toHaveBeenCalledOnce();
    const delegate = { render: vi.fn(() => ["late"]), invalidate() {}, dispose: vi.fn(),
      handleInput: vi.fn(), handleLocalMouse: vi.fn(), setFocused: vi.fn() };
    load.resolve(delegate);
    await flushPromises();
    expect(delegate.dispose).toHaveBeenCalledOnce();
    expect(delegate.render).not.toHaveBeenCalled();
    expect(delegate.handleInput).not.toHaveBeenCalled();
    expect(delegate.handleLocalMouse).not.toHaveBeenCalled();
    expect(delegate.setFocused).not.toHaveBeenCalled();
    expect(selector.render(80)).toEqual([]);
    expect(ready).toHaveBeenCalledOnce();
  });

  it("settles a cancelled selector even when its optional module later fails", async () => {
    const { selector, ready, load } = pendingSelector();
    selector.dispose!();
    await flushPromises();
    expect(ready).toHaveBeenCalledOnce();
    load.reject(new Error("optional module unavailable"));
    await flushPromises();
    expect(selector.render(80)).toEqual([]);
    expect(ready).toHaveBeenCalledOnce();
  });

  it("keeps an open selector pending until its delegate is installed and input replayed", async () => {
    const { selector, ready, load } = pendingSelector();
    selector.handleInput?.("queued");
    selector.setFocused?.(true);
    selector.render(80);
    await flushPromises();
    expect(ready).not.toHaveBeenCalled();
    const delegate = { render: vi.fn(() => ["ready"]), invalidate() {}, handleInput: vi.fn(), setFocused: vi.fn() };
    load.resolve(delegate);
    await flushPromises();
    expect(ready).toHaveBeenCalledOnce();
    expect(delegate.handleInput).toHaveBeenCalledWith("queued");
    expect(delegate.setFocused).toHaveBeenCalledWith(true);
    expect(delegate.render).toHaveBeenCalledWith(80);
    expect(selector.render(80)).toEqual(["ready"]);
    selector.dispose!();
  });

  it("settles an open failed load with the existing recoverable message", async () => {
    const { selector, ready, load } = pendingSelector();
    load.reject(new Error("optional module unavailable"));
    await flushPromises();
    expect(ready).toHaveBeenCalledOnce();
    expect(selector.render(80)).toEqual(["Selector unavailable — Esc close"]);
    selector.dispose!();
  });
});
