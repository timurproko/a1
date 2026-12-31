import { describe, expect, it, vi } from "vitest";
import { DamageAwareTerminalAdapter, PiTuiRuntimeAdapter, PiTuiRuntimeError, PI_TERMINAL_RUNTIME, classifyPiTuiInput, containedRowCount } from "../../../../src/integrations/pi/tui-runtime/index.js";
import type { TerminalComponentPort, TerminalPort } from "../../../../src/contracts/presentation/index.js";
import { displayWidth, padToWidth } from "../../../../src/ui/components/text.js";

describe("owned-screen Ctrl+Shift arrow decoding", () => {
  it.each([
    ["\u001b[1;6A", "\u001b[1;6A"],
    ["\u001b[1;6B", "\u001b[1;6B"],
    ["\u001b[1;6:1A", "\u001b[1;6A"],
    ["\u001b[1;6:2B", "\u001b[1;6B"],
    ["\u001b[1;6:3A", ""],
    ["\u001b[1;2A", "\u001b[1;2A"],
    ["\u001b[1;5B", "\u001b[1;5B"],
    ["\u001b[1;8A", "\u001b[1;8A"],
  ])("normalizes %j to %j without losing modifiers", (input, expected) => {
    expect(PI_TERMINAL_RUNTIME.legacyKeyInput(input)).toBe(expected);
  });
});

class TestComponent implements TerminalComponentPort {
  readonly inputs: string[] = [];
  readonly focus: boolean[] = [];
  invalidations = 0;
  renders = 0;
  disposed = false;

  lines: readonly string[];
  readonly reflectInputs: boolean;
  constructor(lines: readonly string[], reflectInputs = false) { this.lines = lines; this.reflectInputs = reflectInputs; }

  render(): readonly string[] {
    this.renders += 1;
    return this.reflectInputs ? [...this.lines, this.inputs.join("")] : this.lines;
  }

  handleInput(data: string): void {
    this.inputs.push(data);
  }

  invalidate(): void {
    this.invalidations += 1;
  }

  setFocused(focused: boolean): void {
    this.focus.push(focused);
  }

  dispose(): void {
    this.disposed = true;
  }
}

class TestTerminal implements TerminalPort {
  columns = 30;
  rows = 6;
  kittyProtocolActive = false;
  readonly writes: string[] = [];
  starts = 0;
  stops = 0;
  drains = 0;
  failStart = false;
  failStop = false;
  failDrain = false;
  failProgress = false;
  #input: ((data: string) => void) | undefined;
  #resize: (() => void) | undefined;

  start(onInput: (data: string) => void, onResize: () => void): void {
    this.starts += 1;
    if (this.failStart) throw new Error("start failed");
    this.#input = onInput;
    this.#resize = onResize;
  }

  stop(): void {
    this.stops += 1;
    this.#input = undefined;
    this.#resize = undefined;
    if (this.failStop) throw new Error("stop failed");
  }

  async drainInput(): Promise<void> {
    this.drains += 1;
    if (this.failDrain) throw new Error("drain failed");
  }

  write(data: string): void {
    this.writes.push(data);
  }

  input(data: string): void {
    this.#input?.(data);
  }

  resize(columns: number, rows: number): void {
    this.columns = columns;
    this.rows = rows;
    this.#resize?.();
  }

  moveBy(lines: number): void {
    this.write(`move:${lines}`);
  }

  hideCursor(): void {
    this.write("\x1b[?25l");
  }

  showCursor(): void {
    this.write("\x1b[?25h");
  }

  clearLine(): void {
    this.write("\x1b[K");
  }

  clearFromCursor(): void {
    this.write("\x1b[J");
  }

  clearScreen(): void {
    this.write("\x1b[2J\x1b[H");
  }

  setTitle(title: string): void {
    this.write(`title:${title}`);
  }

  setProgress(active: boolean): void {
    if (this.failProgress) throw new Error("progress failed");
    this.write(`progress:${active}`);
  }
}

describe("PiTuiRuntimeAdapter", () => {
  it("owns public fullscreen lifecycle, focus, input, overlays, differential rendering, resize, and restoration", async () => {
    const terminal = new TestTerminal();
    const root = new TestComponent(["unchanged", "before"]);
    const overlay = new TestComponent(["dialog"]);
    const runtime = new PiTuiRuntimeAdapter({ root, terminal, mode: "fullscreen", mouse: false });

    expect(runtime.state).toBe("idle");
    expect(runtime.mode).toBe("fullscreen");
    runtime.start();
    runtime.renderNow(true);
    expect(runtime.state).toBe("running");
    expect(terminal.starts).toBe(1);
    expect(root.focus.at(-1)).toBe(true);
    expect(terminal.writes.join("")).toContain("\x1b[?1049h");
    runtime.setHardwareCursor(true);
    runtime.setClearOnShrink(false);
    runtime.setTerminalProgress(true);
    expect(terminal.writes).toContain("progress:true");

    terminal.input("root");
    runtime.renderNow();
    expect(root.inputs).toEqual(["root"]);

    root.lines = ["unchanged", "after"];
    runtime.renderNow();
    expect(terminal.writes.at(-1)).toContain("after");
    expect(terminal.writes.at(-1)).not.toContain("unchanged");

    const handle = runtime.showOverlay(overlay, { width: 12, anchor: "center" });
    runtime.renderNow();
    terminal.input("overlay");
    runtime.renderNow();
    expect(handle.isFocused()).toBe(true);
    expect(overlay.inputs).toEqual(["overlay"]);
    expect(root.inputs).toEqual(["root"]);
    handle.unfocus({ target: root });
    expect(root.focus.at(-1)).toBe(true);
    handle.focus();
    handle.hide();
    expect(overlay.disposed).toBe(true);
    expect(runtime.hasOverlay()).toBe(false);

    const redraws = runtime.fullRedraws;
    terminal.resize(50, 10);
    runtime.renderNow();
    expect(runtime.viewport()).toEqual({ columns: 50, rows: 10 });
    expect(runtime.fullRedraws).toBeGreaterThan(redraws);

    await runtime.stop({ drainMaxMs: 1, drainIdleMs: 1 });
    expect(runtime.state).toBe("stopped");
    expect(terminal.drains).toBe(1);
    expect(terminal.stops).toBe(1);
    expect(root.disposed).toBe(true);
    expect(terminal.writes.join("")).toContain("\x1b[?1049l");
    expect(terminal.writes.at(-1)).toBe("progress:false");
  });

  it("drops renderer frames while presentation is frozen but still passes control writes and the stop sequence", async () => {
    const terminal = new TestTerminal();
    const root = new TestComponent(["frozen", "before"]);
    const runtime = new PiTuiRuntimeAdapter({ root, terminal, mode: "fullscreen", mouse: false });
    runtime.start();
    runtime.renderNow(true);
    runtime.freezePresentation();
    const before = terminal.writes.length;
    root.lines = ["frozen", "after"];
    runtime.renderNow(true);
    runtime.invalidate();
    runtime.renderNow();
    expect(terminal.writes).toHaveLength(before);
    runtime.writeControl("\x1b[?1003l");
    expect(terminal.writes.at(-1)).toBe("\x1b[?1003l");
    await runtime.stop({ drainInput: false, preserveScreen: true });
    expect(runtime.state).toBe("stopped");
    const afterControl = terminal.writes.slice(before + 1).join("");
    expect(afterControl).toContain("\x1b[?1049l");
    expect(afterControl).not.toContain("after");
    expect(afterControl).not.toContain("\r\x1b[2K");
  });

  it("forwards Pi's exit-time mode restore through every decorator while the presentation is frozen", async () => {
    const restores: Array<{ before: string; after: string }> = [];
    const terminal = Object.assign(new TestTerminal(), {
      restoreOnExit: (before: string, after: string) => { restores.push({ before, after }); },
    });
    const listenersBefore = new Set(process.listeners("exit"));
    const runtime = new PiTuiRuntimeAdapter({
      root: new TestComponent(["root"]),
      terminal,
      mode: "fullscreen",
      mouse: false,
      inputCoordination: { classify: (data, overlay) => classifyPiTuiInput(data, overlay ?? "editor") },
      inputDiagnostics: { onEvent: () => {} },
      decorateTerminal: inner => new DamageAwareTerminalAdapter(inner, {
        regionalScroll: false,
        inspectHyperlinks: () => ({ ranges: [], hasExplicitLink: false, signature: "", replaySafe: true, width: 0 }),
      }),
    });
    runtime.start();
    runtime.renderNow(true);
    const exitRestore = process.listeners("exit").filter(listener => !listenersBefore.has(listener));
    expect(exitRestore).toHaveLength(1);

    runtime.freezePresentation();
    exitRestore[0]!(0);
    expect(restores).toHaveLength(1);
    expect(restores[0]!.before).toContain("\x1b[?25h");
    expect(restores[0]!.after).toContain("\x1b[?1049l");

    await runtime.stop({ drainInput: false, preserveScreen: true });
    expect(process.listeners("exit")).not.toContain(exitRestore[0]);
    exitRestore[0]!(0);
    expect(restores).toHaveLength(1);
  });

  it("holds asynchronous replacement frames until the final forced repaint", async () => {
    const terminal = new TestTerminal();
    const root = new TestComponent(["selector", "before"]);
    const runtime = new PiTuiRuntimeAdapter({ root, terminal, mode: "fullscreen", mouse: false });
    runtime.start();
    runtime.renderNow(true);
    const before = terminal.writes.length;

    const releaseOuter = runtime.beginPresentationHold();
    const releaseInner = runtime.beginPresentationHold();
    expect(runtime.presentationHeld).toBe(true);
    root.lines = ["selector", "after"];
    runtime.renderNow(true);
    expect(terminal.writes).toHaveLength(before);

    releaseOuter();
    runtime.renderNow(true);
    expect(runtime.presentationHeld).toBe(true);
    expect(terminal.writes).toHaveLength(before);

    releaseInner();
    releaseInner();
    expect(runtime.presentationHeld).toBe(false);
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(terminal.writes.slice(before).join("")).toContain("after");

    await runtime.stop({ drainInput: false, preserveScreen: true });
  });

  it("leaves the alternate screen with the last document only when the screen is not preserved", async () => {
    const dumped = new TestTerminal();
    const dumping = new PiTuiRuntimeAdapter({ root: new TestComponent(["dump me"]), terminal: dumped, mode: "fullscreen", mouse: false });
    dumping.start();
    dumping.renderNow(true);
    await dumping.stop({ drainInput: false });
    const dumpedParent = dumped.writes.join("").split("\x1b[?1049l").at(-1)!;
    expect(dumpedParent).toContain("dump me");

    const preserved = new TestTerminal();
    const preserving = new PiTuiRuntimeAdapter({ root: new TestComponent(["keep me"]), terminal: preserved, mode: "fullscreen", mouse: false });
    preserving.start();
    preserving.renderNow(true);
    await preserving.stop({ drainInput: false, preserveScreen: true });
    const preservedParent = preserved.writes.join("").split("\x1b[?1049l").at(-1)!;
    expect(preservedParent).not.toContain("keep me");
    expect(preserved.writes.join("").match(/\x1b\[\?1049l/g)).toHaveLength(1);
  });

  it("reports progress control failure and still performs unconditional cleanup", async () => {
    const terminal = new TestTerminal();
    const runtime = new PiTuiRuntimeAdapter({ root: new TestComponent(["root"]), terminal });
    runtime.start();
    terminal.failProgress = true;
    expect(() => runtime.setTerminalProgress(true)).toThrow("progress failed");
    await expect(runtime.stop()).resolves.toBeUndefined();
    expect(runtime.state).toBe("stopped");
  });

  it("routes and transforms physical input before the TUI in registration order", async () => {
    const terminal = new TestTerminal();
    const root = new TestComponent(["root"]);
    const runtime = new PiTuiRuntimeAdapter({ root, terminal });
    const order: string[] = [];
    const removeFirst = runtime.addPreInputListener(data => {
      order.push(`first:${data}`);
      return { data: data.replace("mouse", "") };
    });
    runtime.addPreInputListener(data => {
      order.push(`second:${data}`);
      return data === "drop" ? { consume: true } : undefined;
    });
    runtime.start();

    terminal.input("mousekey");
    expect(order).toEqual(["first:mousekey", "second:key"]);
    expect(root.inputs).toEqual(["key"]);
    terminal.input("mousedrop");
    expect(root.inputs).toEqual(["key"]);

    removeFirst();
    terminal.input("plain");
    expect(root.inputs).toEqual(["key", "plain"]);
    await runtime.stop();
  });

  it("gives pre-input owners first refusal and drains residual mouse reports before Pi selection", async () => {
    const terminal = new TestTerminal();
    const root = new TestComponent(["selectable root row"]);
    const runtime = new PiTuiRuntimeAdapter({
      root,
      terminal,
      mode: "fullscreen",
      mouse: false,
      consumeUnhandledMouse: true,
    });
    const observed: string[] = [];
    runtime.addPreInputListener(data => {
      observed.push(data);
      return data.includes("claimed") ? { data: data.replace("claimed", "owned") } : undefined;
    });
    runtime.start();
    runtime.renderNow(true);
    const before = terminal.writes.length;
    const press = "\u001b[<0;1;1M";
    const motion = "\u001b[<36;4;1M";
    const release = "\u001b[<0;4;1m";
    terminal.input(`a${press}bclaimed${motion}c${release}d`);
    terminal.input("\u001b[1;2A");
    const paste = `\u001b[200~text ${press} text\u001b[201~`;
    terminal.input(paste);
    runtime.renderNow();

    expect(observed).toEqual([`a${press}bclaimed${motion}c${release}d`, "\u001b[1;2A", paste]);
    expect(root.inputs).toEqual(["abownedcd", "\u001b[1;2A", paste]);
    expect(terminal.writes.slice(before).join("")).not.toContain("\u001b[7m");
    await runtime.stop({ drainInput: false, preserveScreen: true });

    const comparisonTerminal = new TestTerminal();
    const comparison = new PiTuiRuntimeAdapter({
      root: new TestComponent(["selectable root row"]),
      terminal: comparisonTerminal,
      mode: "fullscreen",
      mouse: false,
    });
    comparison.start();
    comparison.renderNow(true);
    const comparisonBefore = comparisonTerminal.writes.length;
    comparisonTerminal.input(press);
    comparisonTerminal.input("\u001b[<32;4;1M");
    comparisonTerminal.input(release);
    comparison.renderNow();
    expect(comparisonTerminal.writes.slice(comparisonBefore).join("")).toContain("\u001b[7m");
    await comparison.stop({ drainInput: false, preserveScreen: true });
  });

  // Invariant: a pointer report's frame paints within Pi's 16 ms minimum interval however much recent frames cost,
  // while content frames keep the pinned Pi's spacing by cost.
  it("schedules a frame asked for during pre-input pointer handling at Pi's minimum interval, not by frame cost", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    // Rationale: every frame costs 30 ms on the renderer's clock, as a long transcript does on a busy computer, so the
    // pinned Pi spaces the next content frame 60 ms after the last one began.
    let clock = 0;
    const performanceNow = vi.spyOn(performance, "now").mockImplementation(() => clock);
    const terminal = new TestTerminal();
    const root = new (class extends TestComponent {
      override render(): readonly string[] {
        clock += 30;
        return super.render();
      }
    })(["resting"]);
    const runtime = new PiTuiRuntimeAdapter({
      root,
      terminal,
      mode: "fullscreen",
      mouse: false,
      consumeUnhandledMouse: true,
      onOverlayGeometry: () => {},
    });
    runtime.addPreInputListener(() => {
      root.lines = ["hovered"];
      runtime.requestRender();
      return { consume: true };
    });
    const advance = async (ms: number) => {
      await new Promise<void>(resolve => setImmediate(resolve));
      await vi.advanceTimersByTimeAsync(ms);
    };
    try {
      runtime.start();
      for (let frame = 0; frame < 5; frame++) runtime.renderNow();
      const hoverStart = terminal.writes.length;
      terminal.input("\u001b[<35;3;1M");
      await advance(16);
      expect(terminal.writes.slice(hoverStart).join("")).toContain("hovered");

      root.lines = ["streamed"];
      const contentStart = terminal.writes.length;
      runtime.requestRender();
      await advance(16);
      expect(terminal.writes.slice(contentStart).join("")).not.toContain("streamed");
      await advance(100);
      expect(terminal.writes.slice(contentStart).join("")).toContain("streamed");
    } finally {
      vi.useRealTimers();
      performanceNow.mockRestore();
      await runtime.stop({ drainInput: false, preserveScreen: true });
    }
  });

  it("coordinates safe custom-viewport input into one current-state immediate render with phase evidence", async () => {
    const terminal = new TestTerminal();
    const root = new TestComponent(["root"], true);
    const phases: Array<{ phase: string; revision: number; pendingDepth: number }> = [];
    const runtime = new PiTuiRuntimeAdapter({
      root,
      terminal,
      mode: "fullscreen",
      inputCoordination: { classify: (data, overlay) => classifyPiTuiInput(data, overlay ?? "editor") },
      inputDiagnostics: { onEvent: event => phases.push(event) },
    });
    runtime.start();
    runtime.renderNow();
    const baselineRenders = root.renders;
    phases.length = 0;

    terminal.input("a");
    terminal.input("b");
    expect(root.inputs).toEqual([]);
    await new Promise<void>(resolve => setImmediate(resolve));

    expect(root.inputs).toEqual(["a", "b"]);
    expect(root.renders).toBe(baselineRenders + 1);
    expect(phases.filter(event => event.phase === "receipt").map(event => event.revision)).toEqual([1, 2]);
    expect(phases.filter(event => event.phase === "semantic-end").map(event => event.revision)).toEqual([1, 2]);
    expect(phases.filter(event => event.phase === "composition-end").at(-1)).toMatchObject({ revision: 2, pendingDepth: 0 });
    expect(phases.filter(event => event.phase === "write-end").at(-1)?.revision).toBe(2);
    await runtime.stop({ drainInput: false, preserveScreen: true });
  });

  it("flushes safe input before barriers and resize without changing synchronous comparison input", async () => {
    const coordinatedTerminal = new TestTerminal();
    const coordinatedRoot = new TestComponent(["root"]);
    const coordinated = new PiTuiRuntimeAdapter({
      root: coordinatedRoot,
      terminal: coordinatedTerminal,
      inputCoordination: { classify: (data, overlay) => classifyPiTuiInput(data, overlay ?? "editor") },
    });
    coordinated.start();
    coordinatedTerminal.input("before");
    coordinatedTerminal.input("\r");
    expect(coordinatedRoot.inputs).toEqual(["before", "\r"]);
    coordinatedTerminal.input("resize-first");
    coordinatedTerminal.resize(40, 8);
    expect(coordinatedRoot.inputs.at(-1)).toBe("resize-first");

    const ownedOverlay = new TestComponent(["owned"]);
    const ownedHandle = coordinated.showOverlay(ownedOverlay, { inputCoordination: "owned" });
    coordinatedTerminal.input("a");
    coordinatedTerminal.input("b");
    expect(ownedOverlay.inputs).toEqual([]);
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(ownedOverlay.inputs).toEqual(["a", "b"]);
    ownedHandle.hide();

    const opaqueOverlay = new TestComponent(["opaque"]);
    coordinated.showOverlay(opaqueOverlay);
    coordinatedTerminal.input("extension-data");
    expect(opaqueOverlay.inputs).toEqual(["extension-data"]);
    await coordinated.stop({ drainInput: false, preserveScreen: true });

    const comparisonTerminal = new TestTerminal();
    const comparisonRoot = new TestComponent(["root"]);
    const comparison = new PiTuiRuntimeAdapter({ root: comparisonRoot, terminal: comparisonTerminal });
    comparison.start();
    comparisonTerminal.input("immediate");
    expect(comparisonRoot.inputs).toEqual(["immediate"]);
    await comparison.stop({ drainInput: false, preserveScreen: true });
  });

  it("preserves Kitty image payloads while clipping excess ordinary columns on the same row", async () => {
    const terminal = new TestTerminal();
    const before = containedRowCount();
    terminal.columns = 5;
    const image = "\u001b_Ga=T,f=100;AQID\u001b\\";
    const root = new TestComponent([image + "12345"]);
    const runtime = new PiTuiRuntimeAdapter({ root, terminal });
    runtime.start();
    expect(() => runtime.renderNow()).not.toThrow();
    expect(containedRowCount()).toBe(before);
    root.lines = [image + "123456"];
    terminal.writes.length = 0;
    expect(() => runtime.renderNow(true)).not.toThrow();
    expect(containedRowCount()).toBeGreaterThan(before);
    const painted = terminal.writes.join("");
    expect(painted).toContain(image);
    expect(painted).toContain("12345");
    expect(painted).not.toContain("123456");
    await runtime.stop();
  });

  it("clips over-width component rows instead of ending the session", async () => {
    const terminal = new TestTerminal();
    const before = containedRowCount();
    terminal.columns = 5;
    const root = new TestComponent(["123456", "fits"]);
    const runtime = new PiTuiRuntimeAdapter({ root, terminal });
    runtime.start();
    expect(() => runtime.renderNow()).not.toThrow();
    expect(containedRowCount()).toBeGreaterThan(before);
    const painted = terminal.writes.join("");
    expect(painted).toContain("12345");
    expect(painted).not.toContain("123456");
    expect(painted).toContain("fits");
    await runtime.stop();
  });

  it("returns fitting rows unchanged and reports no contained rows", async () => {
    const terminal = new TestTerminal();
    const before = containedRowCount();
    terminal.columns = 5;
    const root = new TestComponent(["\u001b[31m12345\u001b[0m", "ab"]);
    const runtime = new PiTuiRuntimeAdapter({ root, terminal });
    runtime.start();
    runtime.renderNow();
    expect(containedRowCount()).toBe(before);
    expect(terminal.writes.join("")).toContain("\u001b[31m12345\u001b[0m");
    await runtime.stop();
  });

  it("closes style and hyperlink state on a clipped row without splitting a grapheme", async () => {
    const terminal = new TestTerminal();
    const before = containedRowCount();
    terminal.columns = 5;
    const family = "\u{1f468}‍\u{1f469}‍\u{1f467}";
    const root = new TestComponent([
      `\u001b[31m\u001b]8;;https://example.test\u0007abcd${family}tail\u001b]8;;\u0007\u001b[0m`,
      "next",
    ]);
    const runtime = new PiTuiRuntimeAdapter({ root, terminal });
    runtime.start();
    expect(() => runtime.renderNow()).not.toThrow();
    expect(containedRowCount()).toBeGreaterThan(before);
    const painted = terminal.writes.join("");
    const clippedRow = painted.slice(painted.indexOf("abcd"), painted.indexOf("next"));
    // Invariant: the wide cluster cannot fit the one remaining cell, so it is dropped whole rather than split.
    expect(clippedRow).not.toContain("\u{1f468}");
    expect(clippedRow).not.toContain("tail");
    expect(clippedRow).toContain("\u001b[0m");
    expect(clippedRow).toContain("\u001b]8;;\u0007");
    await runtime.stop();
  });

  it("contains over-width overlay and layout-mounted component rows", async () => {
    const terminal = new TestTerminal();
    const before = containedRowCount();
    terminal.columns = 20;
    const root = new TestComponent(["root"]);
    const runtime = new PiTuiRuntimeAdapter({ root, terminal });
    runtime.start();
    runtime.renderNow();
    expect(containedRowCount()).toBe(before);
    runtime.showOverlay(new TestComponent(["overlay-row-wider-than-six"]), { width: 6, anchor: "center" });
    expect(() => runtime.renderNow()).not.toThrow();
    expect(containedRowCount()).toBeGreaterThan(before);
    expect(terminal.writes.join("")).not.toContain("overlay-row-wider-than-six");
    await runtime.stop();

    const mountedTerminal = new TestTerminal();
    mountedTerminal.columns = 5;
    const mounted = new PiTuiRuntimeAdapter({
      root: new TestComponent(["root"]),
      terminal: mountedTerminal,
      mode: "fullscreen",
      layoutRoot: { type: "component", component: new TestComponent(["mounted-too-wide"]) },
    });
    mounted.start();
    expect(() => mounted.renderNow()).not.toThrow();
    expect(containedRowCount()).toBeGreaterThan(before);
    expect(mountedTerminal.writes.join("")).not.toContain("mounted-too-wide");
    await mounted.stop();
  });

  it("keeps rendering content the shared geometry measures narrower than the pinned renderer", async () => {
    // Provenance: 2026-11-14 fatal exits. Each sample is one cell wider in the renderer than in
    // A1's shared helper, so a row padded with shared geometry overflows by exactly that cell.
    // A lone regional indicator was a third sample until shared geometry measured it wide too.
    const samples = ["☰", "aः"];
    for (const sample of samples) {
      const terminal = new TestTerminal();
      const before = containedRowCount();
      terminal.columns = 12;
      const row = padToWidth(`x${sample}`, terminal.columns - 1) + "|";
      expect(displayWidth(row)).toBe(terminal.columns);
      const root = new TestComponent([row, "after"]);
      const runtime = new PiTuiRuntimeAdapter({ root, terminal });
      runtime.start();
      expect(() => runtime.renderNow()).not.toThrow();
      expect(containedRowCount()).toBe(before + 1);
      const painted = terminal.writes.join("");
      expect(painted).toContain(sample);
      expect(painted).toContain("after");
      await runtime.stop();
    }
  });

  it("supports adapter-owned input interception without exposing Pi listener types", async () => {
    const terminal = new TestTerminal();
    const root = new TestComponent(["root"]);
    const runtime = new PiTuiRuntimeAdapter({ root, terminal });
    runtime.start();
    runtime.renderNow();

    const removeTransform = runtime.addInputListener(data => ({ data: data.toUpperCase() }));
    terminal.input("changed");
    runtime.renderNow();
    expect(root.inputs).toEqual(["CHANGED"]);
    removeTransform();

    const removeConsume = runtime.addInputListener(() => ({ consume: true }));
    terminal.input("blocked");
    runtime.renderNow();
    expect(root.inputs).toEqual(["CHANGED"]);
    removeConsume();
    const mountedOverlay = new TestComponent(["mounted"]);
    runtime.showOverlay(mountedOverlay);
    await runtime.stop({ drainInput: false, preserveScreen: true });
    expect(mountedOverlay.disposed).toBe(true);
  });

  it("uses the public regular main-screen renderer by default and leaves selection to the terminal", async () => {
    const terminal = new TestTerminal();
    const root = new TestComponent(["[38;2;255;0;0mcolored text[0m", "plain text"]);
    const runtime = new PiTuiRuntimeAdapter({ root, terminal });

    runtime.start();
    runtime.renderNow(true);
    expect(runtime.mode).toBe("regular");
    const frame = terminal.writes.join("");
    expect(frame).not.toContain("[?1049h");
    expect(frame).not.toContain("[?1000h");
    expect(frame).not.toContain("[?1006h");
    expect(frame).toContain("[38;2;255;0;0mcolored text");

    terminal.input("/");
    runtime.renderNow();
    expect(root.inputs).toEqual(["/"]);
    expect(terminal.writes.join("")).not.toContain("Copied!");
    expect(terminal.writes.join("")).not.toContain("]52;");

    await runtime.stop({ drainInput: false, preserveScreen: true });
    expect(terminal.writes.join("")).not.toContain("[?1049l");
  });

  it("switches between public regular and fullscreen renderers without selection patching", async () => {
    const terminal = new TestTerminal();
    const root = new TestComponent(["root"]);
    const runtime = new PiTuiRuntimeAdapter({ root, terminal });
    runtime.start();
    runtime.renderNow(true);

    expect(runtime.switchMode("fullscreen")).toBe(true);
    runtime.renderNow(true);
    expect(runtime.mode).toBe("fullscreen");
    expect(terminal.writes.join("")).toContain("\x1b[?1049h");

    expect(runtime.switchMode("regular")).toBe(true);
    runtime.renderNow(true);
    expect(runtime.mode).toBe("regular");
    expect(terminal.writes.join("")).toContain("\x1b[?1049l");
    await runtime.stop({ drainInput: false, preserveScreen: true });
  });

  it.each(["contain", "chain"] as const)("builds nested scroll layouts with pinned %s overscroll, foreground scrollbars, and disposal", async overscroll => {
    const terminal = new TestTerminal();
    terminal.rows = 8;
    const primary = new TestComponent(Array.from({ length: 16 }, (_, index) => `primary-${index}`));
    const nested = new TestComponent(Array.from({ length: 10 }, (_, index) => `nested-${index}`));
    const runtime = new PiTuiRuntimeAdapter({
      root: primary,
      terminal,
      mode: "fullscreen",
      wheelScrollLines: 2,
      layoutRoot: {
        type: "stack",
        direction: "vertical",
        children: [
          {
            basis: 3,
            node: {
              type: "scroll",
              id: "nested",
              overscroll,
              scrollbar: "always",
              child: { type: "component", component: nested },
            },
          },
          {
            basis: 0,
            grow: 1,
            minSize: 1,
            node: {
              type: "scroll",
              id: "primary",
              primary: true,
              scrollbar: "always",
              child: { type: "component", component: primary },
            },
          },
        ],
      },
    });
    runtime.start();
    runtime.renderNow(true);
    terminal.input("\x1b[<65;5;2M");
    runtime.renderNow();

    terminal.resize(24, 10);
    runtime.renderNow();
    // Rationale: pinned 0.85.1 draws the scrollbar track and thumb as foreground text (90 and 37) rather than a background.
    expect(terminal.writes.join("")).toContain("\x1b[90m");
    await runtime.stop({ drainInput: false, preserveScreen: true });
    expect(primary.disposed).toBe(true);
    expect(nested.disposed).toBe(true);
  });

  it("contains startup and restoration failures and still attempts terminal cleanup", async () => {
    const failedStartTerminal = new TestTerminal();
    failedStartTerminal.failStart = true;
    const failedStartRoot = new TestComponent(["root"]);
    const failedStart = new PiTuiRuntimeAdapter({ root: failedStartRoot, terminal: failedStartTerminal });
    expect(() => failedStart.start()).toThrow(PiTuiRuntimeError);
    expect(failedStart.state).toBe("failed");
    expect(failedStartRoot.disposed).toBe(true);
    expect(failedStartTerminal.stops).toBeGreaterThan(0);

    const failedStopTerminal = new TestTerminal();
    const failedStopRoot = new TestComponent(["root"]);
    const failedStop = new PiTuiRuntimeAdapter({ root: failedStopRoot, terminal: failedStopTerminal });
    failedStop.start();
    failedStop.renderNow();
    failedStopTerminal.failStop = true;
    await expect(failedStop.stop({ drainInput: false })).rejects.toMatchObject({ stage: "restoration" });
    expect(failedStop.state).toBe("failed");
    expect(failedStopRoot.disposed).toBe(true);
    expect(failedStopTerminal.stops).toBeGreaterThanOrEqual(2);
  });
});
