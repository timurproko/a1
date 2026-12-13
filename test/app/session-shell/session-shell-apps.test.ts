import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { AgentSessionRuntime } from "@earendil-works/pi-coding-agent";
import { OwnedUiSessionShell } from "../../../src/app/session-shell/index.js";
import { createPiEngineAdapter } from "../../../src/integrations/pi/engine/index.js";
import { createPiSessionPresenters } from "../../../src/integrations/pi/session-presenters/index.js";
import type { UiRouteSurface } from "../../../src/ui/apps/contracts.js";
import { Runtime } from "./session-shell-fixture.js";
import { TestPresentationTerminal } from "../../features/owned-ui/neutral-port-doubles.js";
import { replayTerminalPaint } from "../../support/rendering/terminal-paint-evidence.js";

const APPS = "\u0010";
const ESC = "\u001b";
const ENTER = "\r";

describe("session application switching", () => {
  it.each(["thin", "thick"] as const)("dims every background cell including the %s rail and right-edge padding", async scrollbarStyle => {
    const agentDir = await mkdtemp(join(tmpdir(), "a1-modal-dim-"));
    const engine = new Runtime([{ role: "user", content: [{ type: "text", text: "bright block reaching the edge ".repeat(300) }] }]);
    const adapter = await createPiEngineAdapter({ cwd: "D:/work", agentDir, sessionId: "modal-dim-test", createRuntime: async () => engine as unknown as AgentSessionRuntime });
    const terminal = new TestPresentationTerminal();
    const shell = new OwnedUiSessionShell({
      presenters: createPiSessionPresenters(adapter),
      engine: { backend: adapter, cwd: "D:/work", sessionLayout: "custom-viewport" },
      presentation: { terminal },
    });
    shell.root.setViewportConfig({ scrollbarAppearance: "always", scrollbarStyle, scrollbarSpeed: "normal" });
    shell.start();
    const paint = async () => {
      shell.runtime.renderNow(true);
      return replayTerminalPaint(terminal.writes.map(data => ({ data, atMs: 0 })), {
        columns: terminal.columns, rows: terminal.rows, synchronizedUpdates: "honor", captureStyles: true,
      });
    };
    try {
      const initial = await paint();
      const glyph = scrollbarStyle === "thin" ? "┃" : "▐";
      expect(initial.final.rows.some(row => row.endsWith(glyph))).toBe(true);
      expect(initial.finalStyles?.some(cell => cell.column === terminal.columns && cell.colors[3] !== 233)).toBe(true);
      for (const anchor of ["center", "right-center"] as const) {
        const modal = shell.runtime.showOverlay({
          render: width => Array.from({ length: 3 }, () => `\u001b[97;45m${"M".repeat(width)}\u001b[0m`), invalidate() {},
        }, { width: 12, anchor, modal: true });
        for (const columns of [80, 46]) {
          terminal.resize(columns, 24);
          // A second frame exercises stable overlay geometry and late rail repaint, not just opening.
          await paint();
          const dimmed = await paint();
          const bounds = modal.getBounds()!;
          expect(bounds).toBeDefined();
          for (let row = 1; row <= terminal.rows; row++) {
            for (let column = 1; column <= terminal.columns; column++) {
              const inPanel = row > bounds.row && row <= bounds.row + bounds.height
                && column > bounds.col && column <= bounds.col + bounds.width;
              const cell = dimmed.finalStyles?.find(style => style.row === row && style.column === column);
              expect(cell, `${column},${row}`).toBeDefined();
              expect(cell!.colors[1], `foreground at ${column},${row}`).toBe(inPanel ? 15 : 240);
              expect(cell!.colors[3], `background at ${column},${row}`).toBe(inPanel ? 5 : 233);
            }
          }
          if (anchor === "center") expect(dimmed.final.rows.some(row => row.endsWith(glyph))).toBe(true);
          else expect(dimmed.final.rows[bounds.row + 1]?.endsWith("M")).toBe(true);
        }
        modal.hide();
        await paint();
        const restored = await paint();
        expect(restored.final.rows.some(row => row.endsWith(glyph))).toBe(true);
        expect(restored.finalStyles?.some(cell => cell.column === terminal.columns && cell.colors[3] !== 233)).toBe(true);
      }
    } finally { await shell.dispose(); await rm(agentDir, { recursive: true, force: true }); }
  });

  it("opens Launcher over Agent and routes, retains the draft, closes replaced apps, and isolates keyboard and pointer input", async () => {
    const agentDir = await mkdtemp(join(tmpdir(), "a1-apps-"));
    const engine = new Runtime([{ role: "assistant", content: [{ type: "text", text: "transcript selection target\n\n".repeat(120) }] }]);
    const adapter = await createPiEngineAdapter({ cwd: "D:/work", agentDir, sessionId: "apps-test", createRuntime: async () => engine as unknown as AgentSessionRuntime });
    const terminal = new TestPresentationTerminal();
    const surfaces: { route: string; input: ReturnType<typeof vi.fn>; mouse: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> }[] = [];
    const shell = new OwnedUiSessionShell({
      presenters: createPiSessionPresenters(adapter),
      engine: { backend: adapter, cwd: "D:/work", sessionLayout: "custom-viewport", routeHost: {
        claims: route => ["settings", "changelog", "hotkeys"].includes(route),
        open: route => {
          const state = { route, input: vi.fn(), mouse: vi.fn(), close: vi.fn() };
          surfaces.push(state);
          let closed = false;
          const surface: UiRouteSurface = {
            id: route, render: (width, height) => Array.from({ length: height }, () => route.padEnd(width)),
            handleInput: key => { state.input(key); return true; }, handleMouse: event => { state.mouse(event); return true; },
            close: () => { closed = true; state.close(); }, isClosed: () => closed,
            onRenderRequested() {}, onExitRequested() {},
          };
          return surface;
        },
      } },
      presentation: { terminal, reload: { minVisibleMs: 0 } },
    });
    shell.start();
    const text = async () => {
      await vi.dynamicImportSettled();
      shell.runtime.renderNow(true);
      const paint = await replayTerminalPaint(terminal.writes.map(data => ({ data, atMs: 0 })), {
        columns: terminal.columns, rows: terminal.rows, synchronizedUpdates: "honor",
      });
      return paint.final.rows.join("\n");
    };
    try {
      shell.root.editor.setText("unfinished draft");
      terminal.input(APPS);
      const launcher = await text();
      expect(launcher).toContain("Launcher");
      terminal.input("\u001b[<0;1;1M\u001b[<32;5;1M\u001b[<0;5;1m");
      expect(await text()).not.toContain("Launcher");
      expect(shell.root.viewport.hasSelection).toBe(false);
      terminal.input(APPS);
      const launcherRows = (await text()).split("\n");
      const row = launcherRows.findIndex(line => line.includes("Settings"));
      const column = launcherRows[row]!.indexOf("Settings") + 1;
      terminal.input(`\u001b[<35;${column};${row + 1}M`);
      expect(await text()).toContain("→ Agent");
      terminal.input(`\u001b[<0;${column};${row + 1}M\u001b[<0;${column};${row + 1}m`);
      expect(await text()).toContain("settings");
      expect(surfaces.map(surface => surface.route)).toEqual(["settings"]);
      const scroll = shell.root.viewportPresentationEvidence().scrollTop;
      const copiedAt = terminal.writes.length;
      terminal.input("\u001b[<64;3;3M\u001b[<0;2;3M\u001b[<32;7;3M\u001b[<0;7;3m");
      await new Promise(resolve => setImmediate(resolve));
      expect(surfaces[0]!.mouse).toHaveBeenCalledTimes(4);
      expect(shell.root.viewportPresentationEvidence().scrollTop).toBe(scroll);
      expect(terminal.writes.slice(copiedAt).join("")).not.toContain("\u001b]52;c;");
      expect(shell.root.editor.getText()).toBe("unfinished draft");
      terminal.input(APPS);
      expect(await text()).toContain("Launcher");
      terminal.input(ESC);
      expect(surfaces[0]!.close).not.toHaveBeenCalled();
      terminal.input(APPS); terminal.input("settings"); terminal.input(ENTER);
      await vi.dynamicImportSettled();
      expect(surfaces).toHaveLength(1);
      terminal.input(APPS); terminal.input("change"); terminal.input(ENTER);
      await vi.dynamicImportSettled();
      expect(surfaces[0]!.close).toHaveBeenCalledOnce();
      expect(surfaces.map(surface => surface.route)).toEqual(["settings", "changelog"]);
      expect(await text()).toContain("changelog");
      terminal.input(APPS); terminal.input("hot"); terminal.input(ENTER);
      await vi.dynamicImportSettled();
      expect(surfaces[1]!.close).toHaveBeenCalledOnce();
      expect(surfaces.map(surface => surface.route)).toEqual(["settings", "changelog", "hotkeys"]);
      expect(await text()).toContain("hotkeys");
      terminal.input(APPS); await text(); terminal.input(ESC);
      expect(surfaces[2]!.close).not.toHaveBeenCalled();
      terminal.input(APPS); terminal.input("hotkeys"); terminal.input(ENTER);
      await vi.dynamicImportSettled();
      expect(surfaces).toHaveLength(3);
      expect(surfaces[2]!.close).not.toHaveBeenCalled();
      terminal.input(APPS); terminal.input(ENTER);
      await vi.dynamicImportSettled();
      expect(shell.runtime.hasOverlay()).toBe(false);
      expect(surfaces[2]!.close).toHaveBeenCalledOnce();
      expect(shell.root.editor.getText()).toBe("unfinished draft");
      expect(engine.session.calls.some(call => call.startsWith("prompt:") || call === "setModel")).toBe(false);
      expect(surfaces.flatMap(surface => surface.input.mock.calls)).toEqual([]);
      await shell.submit("/models");
      expect(await text()).toContain("Models");
      expect(shell.root.usesDefaultInputSurface()).toBe(false);
      expect(shell.runtime.hasOverlay()).toBe(false);
      terminal.input(APPS);
      expect(await text()).not.toContain("Launcher");
      terminal.input(ESC);
      expect(shell.root.editor.getText()).toBe("unfinished draft");
    } finally { await shell.dispose(); await rm(agentDir, { recursive: true, force: true }); }
  });
});
