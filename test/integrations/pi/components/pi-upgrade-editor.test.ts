import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor, setKeybindings, type AutocompleteProvider } from "@earendil-works/pi-tui";
import { createTuiFacade } from "../../../../src/integrations/pi/components/shell-shared-facade.js";
import { KeybindingsManager, useWindowsKeybindings } from "../../../../src/integrations/pi/components/upstream/adjacent/core/keybindings.js";
import { OwnedEditor } from "../../../../src/integrations/pi/components/upstream/components/owned-editor.js";
import { loadHistoryEditor } from "../../../../src/integrations/pi/components/history-editor-loader.js";
import { HistoryEditorCore } from "../../../../src/integrations/pi/components/upstream/history/editor-core.js";
import { decodePrintableKey } from "../../../../src/integrations/pi/components/upstream/history/printable-key.js";

const roots: string[] = [];
afterEach(async () => { await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))); });
const theme = {
  borderColor: (text: string) => text,
  selectList: { selectedPrefix: (text: string) => text, selectedText: (text: string) => text, description: (text: string) => text, scrollInfo: (text: string) => text, noMatch: (text: string) => text },
};
const tui = () => createTuiFacade({ getColumns: () => 80, getRows: () => 24, requestRender() {} });
const turn = () => new Promise(resolve => setTimeout(resolve, 30));

describe("Pi 1.10 editor adoption", () => {
  it.each(["pinned", "history"] as const)("confirms a completion before invoking follow-up on the %s editor base", async mode => {
    const Constructor = mode === "pinned" ? OwnedEditor : await loadHistoryEditor();
    const keys = KeybindingsManager.fromOwnedBindings({ "app.message.followUp": "ctrl+q" });
    setKeybindings(keys);
    const editor = new Constructor(tui(), theme, keys);
    const followUp = vi.fn();
    editor.onAction("app.message.followUp", followUp);
    const provider: AutocompleteProvider = {
      getSuggestions: async () => ({ prefix: "/te", items: [{ value: "/test", label: "test" }, { value: "/text", label: "text" }] }),
      applyCompletion: () => ({ lines: ["look at /test "], cursorLine: 0, cursorCol: 14 }),
    };
    editor.setAutocompleteProvider(provider);
    editor.setText("look at ");
    for (const data of ["/", "t", "e"]) { editor.handleInput(data); await turn(); }
    editor.handleInput("\t");
    await turn();
    expect(editor.isShowingAutocomplete()).toBe(true);
    editor.handleInput("\x11");
    expect(editor.getText()).toBe("look at /test ");
    expect(followUp).not.toHaveBeenCalled();
    editor.handleInput("\x11");
    expect(followUp).toHaveBeenCalledOnce();
  });

  it("moves repeated history entries to the front like the pinned editor", () => {
    setKeybindings(KeybindingsManager.fromOwnedBindings({ "tui.editor.historyPrevious": "ctrl+p" }));
    const pinned = new Editor(tui(), theme);
    const owned = new HistoryEditorCore(tui(), theme);
    for (const editor of [pinned, owned]) {
      for (const prompt of ["one", "two", "one"]) editor.addToHistory(prompt);
    }
    for (const expected of ["one", "two", "two"]) {
      pinned.handleInput("\x10");
      owned.handleInput("\x10");
      expect(owned.getText()).toBe(pinned.getText());
      expect(owned.getText()).toBe(expected);
    }
  });

  it.each([0, 31, 127, 128, 159])("rejects control codepoint %i in modifyOtherKeys sequences", code => {
    expect(decodePrintableKey(`\x1b[27;2;${code}~`)).toBeUndefined();
  });

  it("keeps printable modified text and upstream WSL defaults", () => {
    expect(decodePrintableKey("\x1b[27;2;1046~")).toBe("Ж");
    expect(useWindowsKeybindings("linux", { WSLENV: "TERM" })).toBe(true);
    expect(useWindowsKeybindings("darwin", { WSLENV: "TERM" })).toBe(false);
  });

  it("reports malformed keybindings and recovers after reload without losing the owned input profile", async () => {
    await mkdir(".artifacts", { recursive: true });
    const root = await mkdtemp(join(".artifacts", "pi-keybindings-"));
    roots.push(root);
    await writeFile(join(root, "keybindings.json"), "not json");
    const keys = KeybindingsManager.createForOwnedInput(root);
    expect(keys.getLoadError()).toContain("Invalid keybindings file");
    expect(keys.getKeys("owned.apps.open")).toContain("ctrl+p");
    await writeFile(join(root, "keybindings.json"), JSON.stringify({ "owned.apps.open": "ctrl+o" }));
    keys.reload();
    expect(keys.getLoadError()).toBeUndefined();
    expect(keys.getKeys("owned.apps.open")).toEqual(["ctrl+o"]);
  });
});
