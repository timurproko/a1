import { beforeEach, describe, expect, it, vi } from "vitest";

const filesystem = vi.hoisted(() => ({
  mkdtempSync: vi.fn(), writeFileSync: vi.fn(), readFileSync: vi.fn(), rmSync: vi.fn(),
}));
vi.mock("node:fs", () => filesystem);
import { editInExternalEditor } from "../../../../src/integrations/pi/components/upstream/external-editor.js";

beforeEach(() => {
  vi.resetAllMocks();
  filesystem.mkdtempSync.mockReturnValue(".artifacts/mock-editor");
});

describe("upstream external-editor failure recovery", () => {
  it("reports temporary-directory creation failure instead of rejecting the key handler", async () => {
    filesystem.mkdtempSync.mockImplementation(() => { throw new Error("temporary directory is full"); });
    await expect(editInExternalEditor({ command: "editor", content: "keep this prompt" })).resolves.toEqual({
      status: "failed", message: "External editor failed: temporary directory is full; prompt unchanged",
    });
    expect(filesystem.writeFileSync).not.toHaveBeenCalled();
    expect(filesystem.rmSync).not.toHaveBeenCalled();
  });

  it("cleans up the temporary directory after a prompt-file write failure", async () => {
    filesystem.writeFileSync.mockImplementation(() => { throw new Error("prompt file is not writable"); });
    await expect(editInExternalEditor({ command: "editor", content: "keep this prompt" })).resolves.toEqual({
      status: "failed", message: "External editor failed: prompt file is not writable; prompt unchanged",
    });
    expect(filesystem.rmSync).toHaveBeenCalledWith(".artifacts/mock-editor", { recursive: true, force: true });
  });
});
