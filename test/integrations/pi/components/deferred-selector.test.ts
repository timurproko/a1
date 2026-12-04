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

  it("replays the bounded mixed input queue in order and routes live input through the same dispatcher", async () => {
    const { selector, load, ready } = pendingSelector();
    type Input = string | Parameters<NonNullable<OwnedUiShellComponentPort["handleLocalMouse"]>>[0];
    const received: Input[] = [];
    const inputs: Input[] = Array.from({ length: 40 }, (_, index) => index % 2 === 0
      ? `key-${index}` : { kind: "motion", button: 0, column: index, row: 1 });
    for (const input of inputs) {
      if (typeof input === "string") selector.handleInput?.(input);
      else selector.handleLocalMouse?.(input);
    }
    load.resolve({ render: () => [], invalidate() {}, handleInput: input => { received.push(input); },
      handleLocalMouse: input => { received.push(input); } });
    await flushPromises();
    expect(ready).toHaveBeenCalledOnce();
    expect(received).toEqual(inputs.slice(0, 32));
    selector.handleInput?.("live");
    selector.handleLocalMouse?.({ kind: "release", button: 0, column: 1, row: 1 });
    expect(received.slice(32)).toEqual(["live", { kind: "release", button: 0, column: 1, row: 1 }]);
    selector.dispose!();
  });

  it.each([false, true])("preserves early escape and deferred interrupt routing (deferInterrupt=%s)", async deferInterrupt => {
    const load = Promise.withResolvers<OwnedUiShellComponentPort>();
    const cancel = vi.fn();
    const selector = deferredSelector(() => load.promise, cancel, { deferInterrupt });
    selector.handleInput?.("\u001b");
    selector.handleInput?.("\u0003");
    expect(cancel).toHaveBeenCalledTimes(deferInterrupt ? 1 : 2);
    const handleInput = vi.fn();
    load.resolve({ render: () => [], invalidate() {}, handleInput });
    await flushPromises();
    expect(handleInput.mock.calls).toEqual(deferInterrupt ? [["\u0003"]] : []);
    selector.handleInput?.("\u001b");
    expect(handleInput).toHaveBeenLastCalledWith("\u001b");
    expect(cancel).toHaveBeenCalledTimes(deferInterrupt ? 1 : 2);
    selector.dispose!();
  });

  it("stops replay when a queued input disposes the selector", async () => {
    const { selector, load, ready } = pendingSelector();
    selector.handleInput?.("close");
    selector.handleLocalMouse?.({ kind: "press", button: 0, column: 1, row: 1 });
    selector.handleInput?.("discarded");
    const handleInput = vi.fn(() => selector.dispose!());
    const handleLocalMouse = vi.fn();
    const dispose = vi.fn();
    load.resolve({ render: () => [], invalidate() {}, handleInput, handleLocalMouse, dispose });
    await flushPromises();
    expect(ready).toHaveBeenCalledOnce();
    expect(handleInput.mock.calls).toEqual([["close"]]);
    expect(handleLocalMouse).not.toHaveBeenCalled();
    expect(dispose).toHaveBeenCalledOnce();
    expect(selector.render(80)).toEqual([]);
  });

  it("settles readiness even when placeholder cleanup throws", async () => {
    const { selector, load, ready } = pendingSelector({ render: () => [], invalidate() {},
      dispose: () => { throw new Error("cleanup failed"); } });
    expect(() => selector.dispose!()).toThrow("cleanup failed");
    await flushPromises();
    expect(ready).toHaveBeenCalledOnce();
    const dispose = vi.fn();
    load.resolve({ render: () => [], invalidate() {}, dispose });
    await flushPromises();
    expect(dispose).toHaveBeenCalledOnce();
    expect(ready).toHaveBeenCalledOnce();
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
