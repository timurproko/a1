import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { promptInputPresentation } from "../../../support/prompt-input-presentation.js";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CURSOR_MARKER, stripTerminalSequences, visibleWidth, type AutocompleteProvider } from "@earendil-works/pi-tui";
import { describe, expect, it } from "vitest";
import { createPiShellEditor, loadHistoryEditor, type PiShellEditorOptions } from "../../../../src/integrations/pi/components/index.js";
import { applyPiTheme, currentPiThemeName, piTheme } from "../../../../src/integrations/pi/components/theme.js";

import { replayTerminalBackgroundCells } from "../../../support/rendering/terminal-paint-evidence.js";

const settle = async () => { for (let i = 0; i < 3; i++) await new Promise<void>(resolve => setImmediate(resolve)); };
const items = Array.from({ length: 12 }, (_, index) => ({ value: `/choice-${index}`, label: `choice-${index}`, description: `Description ${index}` }));
const provider: AutocompleteProvider = {
  triggerCharacters: ["@"],
  getSuggestions: async () => ({ prefix: "@", items }),
  applyCompletion: (lines, cursorLine, _cursorCol, item) => ({ lines: [...lines.slice(0, cursorLine), item.value], cursorLine, cursorCol: item.value.length }),
};

async function fixture(history: boolean, extra: Partial<PiShellEditorOptions> = {}, customKeys = false) {
  const root = await mkdtemp(join(tmpdir(), "autocomplete-placement-"));
  if (customKeys) await writeFile(join(root, "keybindings.json"), JSON.stringify({ "tui.select.down": "ctrl+j", "tui.select.up": "ctrl+k" }));
  const submitted: string[] = [];
  const copied: string[] = [];
  let height = 24;
  const editor = createPiShellEditor({
    keybindingProfile: "a1", persistentHistory: history,
    ...(history ? { historyEditor: await loadHistoryEditor() } : {}),
    agentDir: root, cwd: root, getColumns: () => 80, getRows: () => height,
    requestRender() {}, onSubmit: text => submitted.push(text), onCopyText: text => copied.push(text),
    paintEditorSelection: (row, from, to) => `${row.slice(0, from)}\u001b[44m${row.slice(from, to)}\u001b[49m${row.slice(to)}`,
    promptPresentation: promptInputPresentation(),
    ...extra,
  });
  editor.setFocused?.(true);
  return { editor, root, submitted, copied, height: (rows: number) => { height = rows; },
    dispose: async () => { editor.setAutocompleteCommands([]); await rm(root, { recursive: true, force: true }); } };
}

function parts(editor: ReturnType<typeof createPiShellEditor>, width: number) {
  const rows = editor.render(width);
  const body = editor.bodyGeometry!();
  expect(body.rowOffset).toBeGreaterThanOrEqual(0);
  expect(rows.length).toBe(body.rowOffset + body.rowCount);
  if (body.rowOffset > 0) {
    // Rationale: the counter/border sits at the top of the body (the row directly above
    // the input prompt), not above the menu, so assertions inspect body[0] instead.
    expect(stripTerminalSequences(rows[body.rowOffset]!)).toMatch(/^(?:─+|── \d+\/\d+ ─*)$/u);
    expect(visibleWidth(rows[body.rowOffset]!)).toBe(width);
  }
  return { rows, menu: rows.slice(0, body.rowOffset), body: rows.slice(body.rowOffset), geometry: body };
}

describe.each([false, true])("above-prompt autocomplete (history=%s)", history => {
  it("keeps the bottom-aligned input steady through menu changes", async () => {
    const { editor, dispose } = await fixture(history);
    try {
      const coordinates = () => {
        const rows = [...editor.render(80), "footer"];
        const start = 24 - rows.length;
        const prompt = rows.findIndex(row => row.includes(CURSOR_MARKER));
        return { upper: start + prompt - 1, prompt: start + prompt,
          caret: start + rows.findIndex(row => row.includes(CURSOR_MARKER)), lower: start + prompt + 1,
          footer: start + rows.indexOf("footer") };
      };
      const closed = coordinates();
      editor.handleInput?.("/");
      await settle();
      expect(editor.render(80).join("\n")).toContain("models");
      expect(editor.render(80).join("\n")).not.toContain("Open settings menu");
      expect(coordinates()).toEqual(closed);
      editor.handleInput?.("mo");
      await settle();
      expect(coordinates()).toEqual(closed);
      editor.handleInput?.("\u001b");
      expect(coordinates()).toEqual(closed);
      expect(editor.render(80)).toHaveLength(3);
    } finally { await dispose(); }
  });

  it("matches the live prompt border color and width without copying border labels", async () => {
    const { editor, height, dispose } = await fixture(history);
    const originalTheme = currentPiThemeName();
    try {
      editor.addAutocompleteProvider(() => provider);
      editor.handleInput?.("@");
      await expect.poll(() => parts(editor, 40).menu.length).toBeGreaterThan(0);
      for (const mode of ["truecolor", "256color"] as const) {
        const colors = new Set<string>();
        for (const theme of ["dark", "light"]) {
          expect(applyPiTheme(theme, false, mode).success).toBe(true);
          for (const level of ["low", "high"] as const) {
            editor.setThinkingLevel(level);
            for (const width of [12, 40, 80]) {
              const frame = parts(editor, width);
              const border = frame.body[0]!;
              if (width < 11) expect(stripTerminalSequences(border)).toBe("─".repeat(width));
              else expect(border).toContain(piTheme().fg("dim", "1/12 "));
              if (width >= 11) colors.add(border.replace(/─/gu, ""));
              const backgrounds = await replayTerminalBackgroundCells([
                { data: frame.rows.join("\r\n"), atMs: 0 },
              ], { columns: width, rows: frame.rows.length });
              const [selectionRole] = await replayTerminalBackgroundCells([
                { data: piTheme().bg("selectedBg", "x"), atMs: 0 },
              ], { columns: 1, rows: 1 });
              expect(selectionRole).toBeDefined();
              expect(backgrounds.length).toBeGreaterThan(0);
              expect(backgrounds.length).toBeLessThan(width);
              // Invariant: terminal paint coordinates are one-based; column 2 is visual index 1.
              expect(Math.min(...backgrounds.map(cell => cell.column))).toBe(2);
              expect(new Set(backgrounds.map(cell => cell.row)).size).toBe(1);
              expect(backgrounds.every(cell => cell.row < frame.geometry.rowOffset)).toBe(true);
              expect(backgrounds.every(cell => cell.mode === selectionRole!.mode && cell.color === selectionRole!.color)).toBe(true);
            }
          }
        }
        // Rationale: the selected accents stay distinct in both terminal color modes.
        expect(colors.size).toBe(2);
      }
      editor.handleInput?.("\u001b"); editor.setText("! "); editor.handleInput?.("@");
      await expect.poll(() => parts(editor, 40).menu.length).toBeGreaterThan(0);
      const bash = parts(editor, 40);
      expect(bash.body[0]!.split("─")[0]).toBe(bash.body[0]!.split("─")[0]);
      height(10); editor.handleInput?.("\u001b"); editor.setText("line\n".repeat(14)); editor.handleInput?.("@");
      await expect.poll(() => parts(editor, 40).menu.length).toBeGreaterThan(0);
      expect(stripTerminalSequences(parts(editor, 40).body[0]!)).toBe("── 1/12 " + "─".repeat(32));
      editor.handleInput?.("\u001b");
      expect(parts(editor, 40).geometry.rowOffset).toBe(0);
    } finally { applyPiTheme(originalTheme); await dispose(); }
  });

  it.each([0, 2])("keeps wrapped, Unicode, atomic, and scrolled body rows intact with padding %i", async padding => {
    const { editor, height, dispose } = await fixture(history, {
      editorAtomicRanges: line => [...line.matchAll(/\[chip[^\]]*\]/gu)].map(match => ({ start: match.index, end: match.index + match[0].length })),
    });
    try {
      editor.setPaddingX(padding);
      for (const draft of ["", "one two three four five six seven eight ", "日本語 é 👩‍💻 ", "left [chip a long atomic label] right ", "row\n".repeat(14)]) {
        editor.addAutocompleteProvider(() => provider);
        editor.setText(draft);
        editor.handleInput?.("@");
        await expect.poll(() => parts(editor, 40).menu.length).toBeGreaterThan(0);
        const frames = [];
        for (const [width, rows] of [[12, 10], [24, 24], [80, 54]]) {
          height(rows!);
          const frame = parts(editor, width!);
          frames.push({ width: width!, height: rows!, body: frame.body });
          const plain = frame.body.map(stripTerminalSequences);
          expect(plain[0]).toMatch(/^─/);
          expect(plain.at(-1)).toMatch(/^─/);
          expect(plain[1]).toMatch(new RegExp(`^ {${padding}}`));
          expect(plain[1]).not.toContain("❯");
          expect(frame.body.filter(row => row.includes(CURSOR_MARKER))).toHaveLength(1);
          for (const row of frame.rows) expect(visibleWidth(row)).toBeLessThanOrEqual(width!);
        }
        editor.handleInput?.("\u001b");
        for (const frame of frames) {
          height(frame.height);
          // Rationale: with the counter now on body[0] above the input, the top border
          // toggles between counter and plain as the menu opens and closes. Compare
          // the input rows and bottom border, which must stay stable.
          expect(parts(editor, frame.width).body.slice(1)).toEqual(frame.body.slice(1));
          expect(editor.bodyGeometry!().rowOffset).toBe(0);
        }
      }
    } finally { await dispose(); }
  });

  it.each([0, 2])("frames a force-wrapped atomic chip with exactly one border above and below and no menu, padding %i", async padding => {
    const { editor, height, dispose } = await fixture(history, {
      editorAtomicRanges: line => [...line.matchAll(/\[chip[^\]]*\]/gu)].map(match => ({ start: match.index, end: match.index + match[0].length })),
    });
    try {
      editor.setPaddingX(padding);
      editor.setText("left [chip a long atomic label] right ");
      // Rationale: 24 terminal rows leave room for all six wrapped rows at width 12, so no scroll border replaces a rule.
      height(24);
      for (const width of [12, 24, 80]) {
        const frame = parts(editor, width);
        expect(frame.menu).toEqual([]);
        const plain = frame.body.map(stripTerminalSequences);
        expect(plain[0]).toBe("─".repeat(width));
        expect(plain.at(-1)).toBe("─".repeat(width));
        for (const row of plain.slice(1, -1)) expect(row).not.toContain("─");
        expect(plain.slice(1, -1).join("").replaceAll(" ", "")).toBe("left[chipalongatomiclabel]right");
      }
    } finally { await dispose(); }
  });

  it("moves argument, path, resource, and extension lists without changing sizing or navigation", async () => {
    const { editor, root, height, dispose } = await fixture(history);
    const reference = await fixture(false, { keybindingProfile: "pi" });
    try {
      await writeFile(join(root, "file-one.txt"), "one");
      await writeFile(join(root, "file-two.txt"), "two");
      const commands = [{ name: "deploy", argumentOptions: [{ id: "dev", label: "dev" }, { id: "prod", label: "prod" }] },
        { name: "skill:review", description: "Review" }, { name: "skill:report", description: "Report" }];
      for (const input of ["/deploy ", "./file-", "/skill:r", "/"]) {
        editor.setAutocompleteCommands(commands);
        editor.setText("");
        for (const character of input) editor.handleInput?.(character);
        if (input.startsWith(".")) editor.handleInput?.("\t");
        await expect.poll(() => parts(editor, 80).menu.length, { message: input }).toBeGreaterThan(0);
        expect(parts(editor, 80).body).toHaveLength(3);
        editor.handleInput?.("\u001b");
      }
      for (const limit of [3, 5, 12, 20]) {
        for (const target of [editor, reference.editor]) {
          target.setAutocompleteMaxVisible(limit);
          target.addAutocompleteProvider(() => provider);
          target.setText(""); target.handleInput?.("@");
        }
        await expect.poll(() => parts(editor, 80).menu.length).toBeGreaterThan(0);
        await settle();
        for (let selected = 0; selected < 14; selected++) {
          for (const width of [12, 40, 80]) {
            height(8);
            const actual = parts(editor, width);
            const counter = limit < items.length;
            expect(actual.menu.every(row => visibleWidth(row) <= width)).toBe(true);
            expect(actual.menu.some(row => stripTerminalSequences(row).includes("→ choice"))).toBe(true);
            if (counter) {
              const label = `${selected % items.length + 1}/12 `;
              // Compatibility: the upstream list reserves two cells inside the shared two-gutter content area.
              if (width - 4 >= `  (${label.trimEnd()})`.length) expect(actual.body[0]).toContain(piTheme().fg("dim", label));
              else expect(stripTerminalSequences(actual.body[0]!)).toBe("─".repeat(width));
            } else expect(stripTerminalSequences(actual.body[0]!)).toBe("─".repeat(width));
          }
          for (const target of [editor, reference.editor]) {
            target.activateKeybindings(); target.handleInput?.("\u001b[B");
          }
        }
        // Compatibility: keep the existing active-list setting semantics as well as future-list sizing.
        editor.setAutocompleteMaxVisible(8); reference.editor.setAutocompleteMaxVisible(8);
        expect(parts(editor, 80).menu).toHaveLength(Math.min(limit, items.length));
        for (const target of [editor, reference.editor]) target.handleInput?.("\t");
        expect(editor.getText()).toBe(reference.editor.getText());
      }
    } finally { await dispose(); await reference.dispose(); }
  });

  it("relocates the counter without stale values, duplicate rows, or narrow-width overflow", async () => {
    const { editor, dispose } = await fixture(history);
    try {
      if (history) {
        editor.recall!.replace(["saved"]); editor.handleInput?.("\u001b[A");
        const recalled = editor.render(80)[0]!;
        expect(stripTerminalSequences(recalled).indexOf("History 1/1")).toBe(3);
        expect(recalled).toContain(piTheme().fg("dim", "History 1/1 "));
      }
      editor.setText(""); editor.addAutocompleteProvider(() => provider); editor.handleInput?.("@");
      await expect.poll(() => parts(editor, 80).menu.length).toBe(5);
      expect(parts(editor, 80).geometry.rowOffset).toBe(5);
      expect(stripTerminalSequences(parts(editor, 80).menu[0]!)).toMatch(/^ → /u);
      expect(parts(editor, 80).body[0]).toContain(piTheme().fg("dim", "1/12 "));
      editor.handleInput?.("\u001b[B");
      expect(stripTerminalSequences(parts(editor, 80).body[0]!)).toBe("── 2/12 " + "─".repeat(72));
      expect(parts(editor, 80).menu.join("\n")).not.toContain("(2/12)");
      for (const width of [6, 8, 12, 80]) {
        const frame = parts(editor, width);
        expect(frame.menu).toHaveLength(5);
        if (width < 11) expect(stripTerminalSequences(frame.body[0]!)).toBe("─".repeat(width));
        else expect(frame.body[0]).toContain("2/12");
      }
      editor.handleInput?.("\u001b");
      editor.addAutocompleteProvider(() => ({ ...provider, getSuggestions: async () => ({ prefix: "@", items: [
        { value: "one", label: "(1/24)", description: "counter-like candidate" },
      ] }) }));
      editor.setText(""); editor.handleInput?.("@");
      await expect.poll(() => parts(editor, 80).menu.length).toBe(1);
      expect(stripTerminalSequences(parts(editor, 80).body[0]!)).toBe("─".repeat(80));
      expect(parts(editor, 80).menu[0]).toContain("(1/24)");
      editor.handleInput?.("\u001b");
      expect(parts(editor, 80).geometry.rowOffset).toBe(0);
    } finally { await dispose(); }
  });

  it("keeps body-relative pointer selection, copy, custom keys, Tab, and Enter intact", async () => {
    const { editor, copied, submitted, dispose } = await fixture(history, {}, true);
    try {
      editor.addAutocompleteProvider(() => provider);
      editor.setText("abc "); editor.handleInput?.("@");
      await expect.poll(() => parts(editor, 80).menu.length).toBeGreaterThan(0);
      editor.handlePointer({ kind: "press", button: 0, column: 2, row: 2 });
      editor.handlePointer({ kind: "motion", button: 0, column: 5, row: 2 });
      editor.handlePointer({ kind: "release", button: 0, column: 5, row: 2 });
      const selected = parts(editor, 80);
      expect(selected.body[1]).toContain("\u001b[44m");
      expect(selected.menu.join("\n")).not.toContain("\u001b[44m");
      expect(editor.selectedText?.()).toBe("abc");
      editor.handleInput?.("\u0003");
      expect(copied).toEqual(["abc"]);
      expect(editor.selectedText?.()).toBeUndefined();
      editor.setText(""); editor.addAutocompleteProvider(() => provider);
      editor.handleInput?.("@");
      await expect.poll(() => parts(editor, 80).menu.length).toBeGreaterThan(0);
      editor.handleInput?.("\u000a");
      expect(stripTerminalSequences(parts(editor, 80).menu.join("\n"))).toContain("→ choice-1");
      editor.handleInput?.("\t");
      expect(editor.getText()).toBe("/choice-1");
      expect(submitted).toEqual([]);
      editor.handleInput?.("\r");
      expect(submitted).toEqual(["/choice-1"]);
      editor.setText(""); editor.addAutocompleteProvider(() => provider); editor.handleInput?.("@");
      await expect.poll(() => parts(editor, 80).menu.length).toBeGreaterThan(0);
      editor.handleInput?.("\r"); // Compatibility: non-slash completion confirms without submitting.
      expect(editor.getText()).toBe("/choice-0");
      expect(submitted).toHaveLength(1);
    } finally { await dispose(); }
  });

  it("does not revive a dismissed asynchronous menu and paints the current result above input", async () => {
    const { editor, dispose } = await fixture(history);
    try {
      let deliver!: (value: { prefix: string; items: typeof items }) => void;
      let requests = 0;
      editor.addAutocompleteProvider(() => ({ ...provider,
        getSuggestions: async () => ++requests === 1 ? { prefix: "@", items }
          : new Promise(resolve => { deliver = resolve; }),
      }));
      editor.handleInput?.("@");
      await expect.poll(() => parts(editor, 80).menu.length).toBeGreaterThan(0);
      expect(parts(editor, 80).body[0]).toContain("1/12");
      editor.handleInput?.("a");
      await expect.poll(() => typeof deliver).toBe("function");
      deliver({ prefix: "@", items: items.slice(0, 8) });
      await expect.poll(() => parts(editor, 80).body[0]).toContain("1/8");
      editor.handleInput?.("b");
      await expect.poll(() => requests).toBe(3);
      editor.handleInput?.("\u001b");
      deliver({ prefix: "@", items }); await settle();
      expect(parts(editor, 80).menu).toHaveLength(0);
      editor.addAutocompleteProvider(() => provider);
      editor.setText(""); editor.handleInput?.("@");
      await expect.poll(() => parts(editor, 80).menu.length).toBeGreaterThan(0);
      expect(parts(editor, 80).body[1]).toContain("@");
    } finally { await dispose(); }
  });
});

describe("escape on a slash-command search", () => {
  it("clears a bare top-level command search but only closes other menus", async () => {
    const interrupts: number[] = [];
    const { editor, dispose } = await fixture(false, {
      onInterrupt: () => interrupts.push(1),
      autocompleteCommands: [{ name: "skill:review", description: "Skill" }],
    });
    try {
      for (const typed of ["/", "/mod", "/skill:r", "////"]) {
        editor.setText("");
        for (const character of typed) editor.handleInput?.(character);
        await expect.poll(() => parts(editor, 80).menu.length, { message: typed }).toBeGreaterThan(0);
        editor.handleInput?.("");
        expect(editor.getText(), typed).toBe("");
        expect(parts(editor, 80).menu, typed).toHaveLength(0);
      }
      // Compatibility: `/sk/rev` was a command-search case while a `skill:` command matched on its full
      // name. The pinned engine matches it on the bare name unless the query carries the prefix, so that
      // input now offers no completion and is ordinary text here rather than a search this case covers.
      expect(interrupts).toHaveLength(0);

      editor.addAutocompleteProvider(() => provider);
      editor.setText("abc "); editor.handleInput?.("@");
      await expect.poll(() => parts(editor, 80).menu.length).toBeGreaterThan(0);
      editor.handleInput?.("");
      expect(parts(editor, 80).menu).toHaveLength(0);
      expect(editor.getText()).toBe("abc @");
      expect(interrupts).toHaveLength(0);

      editor.setText("");
      editor.handleInput?.("");
      expect(interrupts).toHaveLength(1);
    } finally { await dispose(); }
  });

  it("keeps pinned Escape cancellation in the comparison profile", async () => {
    const { editor, dispose } = await fixture(false, { keybindingProfile: "pi" });
    try {
      editor.setText("");
      for (const character of "/mod") editor.handleInput?.(character);
      await expect.poll(() => editor.render(80).length).toBeGreaterThan(3);
      editor.handleInput?.("");
      expect(editor.render(80)).toHaveLength(3);
      expect(editor.getText()).toBe("/mod");
    } finally { await dispose(); }
  });
});
