import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { PackageMessageCapture } from "../support/package-message-capture.js";

it("does not restart a failed producer and awaits owned process disposal", async () => {
  const root = await mkdtemp(join(tmpdir(), "package-capture-failure-"));
  const captures = new PackageMessageCapture();
  try {
    await expect(captures.capture("pinned", root, [{ id: "invalid", pinnedArgs: ["not-a-package-command"] }], 0)).rejects.toThrow("package capture closed");
    expect(captures.producerLaunches).toBe(1);
    await expect(captures.capture("pinned", root, [{ id: "valid", pinnedArgs: ["list"] }], 0)).rejects.toThrow("package capture closed");
    expect(captures.producerLaunches).toBe(1);
  } finally {
    await captures.close();
    await rm(root, { recursive: true, force: true });
  }
}, 30_000);

it("leaves a request home removable while producers that loaded from an empty transform cache stay alive", async () => {
  // Platform: from tsx 4.23 the first uncached transform starts a long-lived esbuild service in the worker's working
  // directory, and on Windows a service started inside the request home kept the home from being removed (EBUSY).
  const temporary = await mkdtemp(join(tmpdir(), "package-capture-cold-"));
  const root = await mkdtemp(join(tmpdir(), "package-capture-home-"));
  const captures = new PackageMessageCapture({ temporaryDirectory: temporary });
  const cases = [{ id: "models", pinnedArgs: ["update", "--models"], ownedArgs: ["update", "--models"], scenario: { kind: "success" } }];
  try {
    for (const producer of ["pinned", "owned"] as const) {
      expect(await captures.capture(producer, root, cases, 0)).toEqual([{ id: "models", stdout: "Model catalogs refreshed\n", stderr: "", code: 0 }]);
    }
    await expect(rm(root, { recursive: true })).resolves.toBeUndefined();
  } finally {
    await captures.close();
    await rm(root, { recursive: true, force: true });
    await rm(temporary, { recursive: true, force: true });
  }
}, 60_000);
