import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { discoverReleasePayload } from "../../../src/foundation/release/release.js";

vi.mock("node:fs/promises", async importOriginal => ({ ...await importOriginal<typeof fs>() }));
const roots: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })));
});

async function fixture() {
  const root = await fs.realpath(await fs.mkdtemp(join(tmpdir(), "a1-release-discovery-")));
  roots.push(root);
  await fs.mkdir(join(root, "dist"));
  await fs.writeFile(join(root, "package.json"), JSON.stringify({ name: "@timurproko/a1", version: "1.0.0", files: ["dist"] }));
  return root;
}

describe("bounded release payload discovery", () => {
  it("overlaps metadata reads under one 32-operation bound while retaining every nested file exactly once", async () => {
    const root = await fixture();
    const paths = Array.from({ length: 96 }, (_, index) => `dist/group-${index % 8}/file-${index}.js`);
    for (const path of paths) {
      await fs.mkdir(dirname(resolve(root, path)), { recursive: true });
      await fs.writeFile(resolve(root, path), `export const value = ${JSON.stringify(path)};`);
    }
    const stat = fs.lstat;
    let active = 0, maximum = 0;
    const inspected: string[] = [];
    vi.spyOn(fs, "lstat").mockImplementation(async path => {
      active++;
      maximum = Math.max(maximum, active);
      inspected.push(String(path));
      try { return await stat(path); }
      finally { active--; }
    });
    const reads: string[] = [];
    const discovered = await discoverReleasePayload(root, { onSourceRead: path => reads.push(path) });
    expect(discovered.paths).toEqual(["package.json", ...paths].sort());
    expect(new Set(inspected).size).toBe(inspected.length);
    expect(maximum).toBeGreaterThan(1);
    expect(maximum).toBeLessThanOrEqual(32);
    expect(active).toBe(0);
    expect(reads).toEqual(["package.json"]);
    expect([...discovered.cachedFiles.keys()]).toEqual(["package.json"]);
  });

  it("rejects a nested symbolic link rather than traversing outside the payload", async () => {
    const root = await fixture();
    const outside = await fixture();
    await fs.mkdir(join(root, "dist", "nested"));
    await fs.symlink(join(outside, "dist"), join(root, "dist", "nested", "link"), "junction");
    await expect(discoverReleasePayload(root)).rejects.toThrow("release payload contains a symbolic link: dist/nested/link");
  });

  it("fails closed for unsupported entries and metadata errors", async () => {
    const root = await fixture();
    const file = join(root, "dist", "file.js");
    await fs.writeFile(file, "export {};");
    const stat = fs.lstat;
    const metadata = await stat(file);
    const inspect = vi.spyOn(fs, "lstat").mockImplementation(async path => String(path) === file
      ? Object.assign(metadata, { isFile: () => false, isDirectory: () => false, isSymbolicLink: () => false }) : stat(path));
    await expect(discoverReleasePayload(root)).rejects.toThrow("release payload contains an unsupported entry: dist/file.js");
    inspect.mockImplementation(async path => {
      if (String(path) === file) throw Object.assign(new Error("metadata refused"), { code: "EACCES" });
      return stat(path);
    });
    await expect(discoverReleasePayload(root)).rejects.toMatchObject({ code: "EACCES" });
  });
});
