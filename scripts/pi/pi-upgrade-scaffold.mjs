/** Writes a missing upgrade scaffold from the maintained Pi identity spec without replacing reviewer-owned planning files. */
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { changeId, renderUpgradeChange } from "./pi-upgrade-report.mjs";

export async function writeUpgradeScaffold({ repository, ...input }) {
  const changeRoot = join(repository, "openspec", "changes", changeId(input.version));
  // Invariant: even a partially authored change belongs to its reviewer, not the nightly sync.
  try {
    await access(changeRoot);
    return false;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const specPath = join(repository, "openspec", "specs", "pi-upgrade-maintenance", "spec.md");
  const maintenanceSpec = await readFile(specPath, "utf8");
  const files = renderUpgradeChange({ ...input, maintenanceSpec });
  for (const [path, content] of Object.entries(files)) {
    const destination = join(repository, path);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, content);
  }
  return true;
}
