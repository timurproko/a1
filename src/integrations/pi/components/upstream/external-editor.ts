/**
 * Provenance: @earendil-works/pi-coding-agent 1.12.0 (MIT), commit 145f6b3a1f9239e82e587ad60a17290227ae1b55,
 * packages/coding-agent/src/modes/interactive/external-editor.ts.
 * Modifications: Mechanical port: retain temporary prompt file, asynchronous inherited-stdio editor
 * process, completion readback, and best-effort cleanup behind the owned extension-editor component.
 * Deviations: none.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TUI, TuiMainScreen } from "@earendil-works/pi-tui";

/** Leave the transcript in terminal scrollback while the external editor owns the terminal. */
export function stopForExternalEditor(tui: TUI): void {
  if (tui.mode === "regular") {
    tui.stop();
    return;
  }

  // Without a viewport height the fullscreen layout gives the transcript just one row.
  // Render the same children directly, clearing the previous dump on repeated launches.
  tui.stop({ preserveScreen: true });
  const transcript = new TuiMainScreen(tui.terminal, tui.getShowHardwareCursor());
  for (const child of tui.children) transcript.addChild(child);
  transcript.renderNow(true);
  transcript.stop();
}

export async function editInExternalEditor(options: { readonly command: string; readonly content: string }): Promise<
  { readonly status: "complete"; readonly content: string } | { readonly status: "failed"; readonly message: string }
> {
  let directory: string | undefined;
  try {
    directory = mkdtempSync(join(tmpdir(), "pi-editor-"));
    const filePath = join(directory, "prompt.md");
    writeFileSync(filePath, options.content, "utf-8");
    const [editor, ...editorArgs] = options.command.split(" ");
    if (!editor) return { status: "failed", message: "No external editor command is configured" };
    process.stdout.write(`Launching external editor: ${options.command}\nPi will resume when the editor exits.\n`);
    const exit = await new Promise<number | NodeJS.Signals | null>(resolve => {
      const child = spawn(editor, [...editorArgs, filePath], {
        stdio: "inherit",
        shell: process.platform === "win32",
      });
      child.on("error", () => resolve(null));
      child.on("close", (code, signal) => resolve(code ?? signal));
    });
    if (exit === null) {
      return { status: "failed", message: `Failed to launch external editor: ${options.command}` };
    }
    if (exit !== 0) {
      return {
        status: "failed",
        message: `External editor exited with ${typeof exit === "number" ? `code ${exit}` : exit}; prompt unchanged`,
      };
    }
    // Rationale: upstream strips the BOM through a private util the package does not export; the check lives here.
    const edited = readFileSync(filePath, "utf-8");
    return { status: "complete", content: (edited.startsWith("\uFEFF") ? edited.slice(1) : edited).replace(/\n$/, "") };
  } catch (error) {
    // Invariant: key handlers report editor setup/read failures without crashing the agent or replacing its prompt.
    return { status: "failed", message: `External editor failed: ${error instanceof Error ? error.message : String(error)}; prompt unchanged` };
  } finally {
    try {
      if (directory) rmSync(directory, { recursive: true, force: true });
    } catch {
      // Rationale: temporary-file cleanup must not replace the editor's result.
    }
  }
}
