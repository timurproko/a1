import { tmpdir } from "node:os";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { describe, expect, it, vi } from "vitest";
import { renderUpdateProgressBar } from "../../../src/foundation/release/update.js";
import { SHARED_PROGRESS_ACCENT_ANSI } from "../../../src/contracts/presentation/index.js";
import { earlyAccentPalette } from "../../../src/foundation/release/early-accent.js";
import { PRODUCT_IDENTITY } from "../../../src/product-identity.js";
import {
  createNpmProcessRunner,
  PRODUCT_PACKAGE,
  runSelfUpdate,
  updateNpmInstallArguments,
  UPDATE_ALREADY_RUNNING_EXIT_CODE,
  UPDATE_JOURNAL_SCHEMA,
  type ProcessRequest,
  type ProcessResult,
  type UpdateFileSystem,
  type UpdateLifecycleCoordinator,
  type UpdateOutput,
  type UpdateProcessRunner,
  type UpdateTransactionJournal,
  type UpdateTransactionPhase,
} from "../../../src/foundation/release/index.js";
import { acquireUpdateExecutionLease } from "../../../src/foundation/release/update-execution-lease.js";
import { UpdateTransactionStore } from "../../../src/foundation/release/update-transaction.js";
import { UpdateRecoveryPendingError } from "../../../src/foundation/release/update-recovery.js";
import type { UpdateInstaller } from "../../../src/foundation/release/update-installer.js";
import { fakeUpdateInstaller, replacementResult } from "../../support/update-installer-fake.js";

interface Invocation {
  command: string;
  arguments: readonly string[];
  request: ProcessRequest;
}

const NEWLINE = String.fromCharCode(10);
const RETURN = String.fromCharCode(13);
const globalRootForPrefix = (prefix: string) => process.platform === "win32"
  ? resolve(prefix, "node_modules")
  : resolve(prefix, "lib", "node_modules");
const TEST_PREFIX = resolve("fixtures", "prefix");
const TEST_GLOBAL_ROOT = globalRootForPrefix(TEST_PREFIX);
const LEGACY_TEST_GLOBAL_ROOT = resolve("fixtures", "global");

/**
 * What a terminal would be showing: a carriage return rewrites the row, so only
 * what follows the last one survives on each line.
 */
function rendered(text: string): string[] {
  return text
    .split(NEWLINE)
    .map(line => line.slice(line.lastIndexOf(RETURN) + 1).trim())
    .filter(line => line.length > 0);
}

function createHarness(options: {
  current?: string;
  packageRoot?: string;
  globalRoot?: string;
  responses?: Array<ProcessResult | Error>;
  transactionPhase?: UpdateTransactionPhase;
  transactionTarget?: string;
} = {}) {
  const globalRoot = options.globalRoot ?? TEST_GLOBAL_ROOT;
  const packageRoot = options.packageRoot ?? resolve(globalRoot, "@timurproko", "a1");
  const responses = [...(options.responses ?? [])];
  const invocations: Invocation[] = [];
  const stdout: string[] = [];
  const stderr: string[] = [];
  const fileSystem: UpdateFileSystem = {
    async readFile(path) {
      return path.endsWith("package.json")
        ? JSON.stringify({ name: PRODUCT_PACKAGE, version: options.current ?? "1.2.3" })
        : "node_modules/@timurproko/a1/bin/cli.js";
    },
    async realpath(path) {
      return resolve(path) === LEGACY_TEST_GLOBAL_ROOT ? globalRoot : resolve(path);
    },
    async lstat() {
      return { mode: 0o755, isFile: () => true, isSymbolicLink: () => false };
    },
  };
  const output: UpdateOutput = {
    stdout: message => stdout.push(message),
    stderr: message => stderr.push(message),
  };
  const lifecycleCalls: string[] = [];
  const lifecycle: UpdateLifecycleCoordinator = {
    async targetIsActive() { return false; },
    async verifyPackageUnlocked(path) { lifecycleCalls.push(`unlock:${path}`); },
    async activateInstalled(path, targetVersion, phase) {
      lifecycleCalls.push(`activate:${path}:${targetVersion}`);
      for (const value of ["materialized", "certified", "active-reference-committed"] as const) await phase(value);
    },
  };
  let transaction: Awaited<ReturnType<UpdateTransactionJournal["read"]>> = options.transactionPhase ? {
    schema: UPDATE_JOURNAL_SCHEMA,
    transactionId: "interrupted-update",
    channel: "stable",
    targetVersion: options.transactionTarget ?? "1.3.0",
    packageRoot,
    priorActiveReleaseId: "prior-release",
    phase: options.transactionPhase,
    status: "active",
    error: null,
    startedAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
  } : null;
  const transactionStore: UpdateTransactionJournal = {
    path: resolve("fixtures", "update-transaction.json"),
    async read() { return transaction; },
    async begin(input) {
      const now = new Date(0).toISOString();
      transaction = transaction ?? { schema: UPDATE_JOURNAL_SCHEMA, transactionId: "test-update", ...input, phase: "shutdown-intent", status: "active", error: null, startedAt: now, updatedAt: now };
      return transaction;
    },
    async advance(phase) { if (!transaction) throw new Error("missing test transaction"); transaction = { ...transaction, phase }; return transaction; },
    async recordActiveError(error) { if (!transaction) throw new Error("missing test transaction"); transaction = { ...transaction, error }; return transaction; },
    async finish(status, error = null) { if (!transaction) throw new Error("missing test transaction"); transaction = { ...transaction, status, error }; return transaction; },
    async clearCompleted() { if (transaction?.status !== "active") transaction = null; },
  };
  const runner: UpdateProcessRunner = async (command, arguments_, request) => {
    invocations.push({ command, arguments: arguments_, request });
    const response = responses.shift();
    if (response === undefined) throw new Error("Unexpected process invocation");
    if (response instanceof Error) throw response;
    return response;
  };

  const harness = {
    environment: { A1_DATA_DIR: resolve(tmpdir(), "a1-update-test-data", String(process.pid)) },
    fileSystem,
    globalRoot,
    invocations,
    lifecycle,
    lifecycleCalls,
    output,
    packageRoot,
    runner,
    stderr,
    stdout,
    transactionStore,
    installer: undefined as unknown as UpdateInstaller,
  };
  // Invariant: the installer reads the runner at call time, because tests replace it after setup.
  harness.installer = fakeUpdateInstaller(() => harness.runner);
  return harness;
}

const success = (stdout = ""): ProcessResult => ({ code: 0, stdout });

/** A registry package document whose per-version manifests are the given objects. */
function published(versions: Record<string, unknown>) {
  const urls: string[] = [];
  return {
    urls,
    fetcher: async (url: string) => {
      urls.push(url);
      return { ok: true, status: 200, text: async () => JSON.stringify({ name: PRODUCT_PACKAGE, versions }) };
    },
  };
}
const installArguments = (version: string, globalRoot = TEST_GLOBAL_ROOT) => updateNpmInstallArguments(globalRoot, version);

describe("update progress presentation", () => {
  it.each([
    [-10, 0, 0],
    [0, 0, 0],
    [25, 25, 10],
    [49.6, 50, 19],
    [100, 100, 38],
    [110, 100, 38],
  ])("renders %s with uniform centered strokes and one space before the percentage", (input, percent, filled) => {
    const frame = renderUpdateProgressBar(input);
    const bar = "━".repeat(38);

    expect(stripVTControlCharacters(frame)).toBe(`${bar} ${percent}%`);
    expect(frame).toBe(
      `${SHARED_PROGRESS_ACCENT_ANSI}${"━".repeat(filled)}`
      + `\u001b[38;2;102;102;102m${"━".repeat(38 - filled)}`
      + `\u001b[38;2;128;128;128m ${percent}%\u001b[39m`,
    );
  });

  it("paints an explicit saved accent without changing meter cells or neutral roles", () => {
    const accent = earlyAccentPalette("green").accent;
    const frame = renderUpdateProgressBar(25, accent);
    expect(frame).toContain(`${accent}${"━".repeat(10)}`);
    expect(stripVTControlCharacters(frame)).toBe(`${"━".repeat(38)} 25%`);
    expect(frame).toContain("\u001b[38;2;128;128;128m 25%\u001b[39m");
  });
});

describe("A1 self-update orchestration", () => {
  it("reports the shared execution owner without mutating when another update is active", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${TEST_GLOBAL_ROOT}\n`)] });
    const lease = await acquireUpdateExecutionLease({
      dataDir: harness.environment.A1_DATA_DIR,
      packageRoot: harness.packageRoot,
      channel: "stable",
      targetVersion: "1.3.0",
      mode: "automatic",
    });
    expect(lease.status).toBe("acquired");
    if (lease.status !== "acquired") return;
    try {
      await expect(runSelfUpdate(harness)).resolves.toBe(UPDATE_ALREADY_RUNNING_EXIT_CODE);
      expect(harness.stderr.join("")).toContain("update already in progress for 1.3.0");
      expect(harness.lifecycleCalls).toEqual([]);
    } finally {
      await lease.release();
    }
  });

  it("reinstalls the current version when it is not the active release", async () => {
    const latest = "1.2.3";
    const harness = createHarness({ responses: [success(`${latest}\n`), success(`${resolve("fixtures", "global")}\n`), success(), success()] });

    await expect(runSelfUpdate(harness)).resolves.toBe(0);

    expect(harness.invocations).toEqual([
      { command: "npm", arguments: ["view", `${PRODUCT_PACKAGE}@latest`, "version"], request: { captureStdout: true } },
      { command: "npm", arguments: ["root", "--global"], request: { captureStdout: true } },
      { command: "npm", arguments: installArguments(latest), request: { captureStdout: true } },
    ]);
    expect(harness.stdout.join("")).toContain(`a1 updated successfully to ${latest}`);
  });

  it.each([
    ["release", "1.2.3", "stable", "latest", "1.2.2"],
    ["development", "1.3.0-dev.9", "next", "next", "1.3.0-dev.8"],
  ] as const)("never downgrades to a lower %s channel head", async (_label, current, channel, distTag, head) => {
    const harness = createHarness({ current, responses: [success(`${head}\n`)] });

    await expect(runSelfUpdate({ ...harness, channel })).resolves.toBe(0);

    expect(harness.invocations).toEqual([
      { command: "npm", arguments: ["view", `${PRODUCT_PACKAGE}@${distTag}`, "version"], request: { captureStdout: true } },
    ]);
    expect(harness.stdout.join("")).toBe("a1 is up to date — no update needed.\n");
    expect(harness.lifecycleCalls).toEqual([]);
  });

  it("still switches from a development build to a lower stable release", async () => {
    const harness = createHarness({ current: "1.3.0-dev.9" });
    harness.fileSystem.realpath = async path => path;
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      if (arguments_[0] === "view") return success("1.2.9\n");
      if (arguments_[0] === "root") return success(`${harness.globalRoot}\n`);
      return success();
    };

    await expect(runSelfUpdate(harness)).resolves.toBe(0);

    expect(harness.invocations.at(-1)).toEqual({ command: "npm", arguments: installArguments("1.2.9"), request: { captureStdout: true } });
    expect(harness.stdout.join("")).toBe("a1 update: 1.3.0-dev.9 → 1.2.9\na1 updated successfully to 1.2.9\n");
  });

  it("installs an older preview the user names", async () => {
    const harness = createHarness({ current: "1.3.0-dev.108" });
    harness.fileSystem.realpath = async path => path;
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      if (arguments_[0] === "root") return success(harness.globalRoot + NEWLINE);
      return success();
    };

    await expect(runSelfUpdate({ ...harness, fetcher: published({ "1.3.0-dev.107": {}, "1.3.0-dev.108": {} }).fetcher, channel: "next", target: "107" })).resolves.toBe(0);

    expect(harness.invocations.at(-1)).toEqual({ command: "npm", arguments: installArguments("1.3.0-dev.107"), request: { captureStdout: true } });
    expect(harness.stdout.join("")).toContain("1.3.0-dev.108 → 1.3.0-dev.107");
  });

  it("installs an exact newer version for a canonical managed global package", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(), success()] });
    harness.fileSystem.realpath = async path => path;
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      if (arguments_[0] === "view") return success("1.3.0\n");
      if (arguments_[0] === "root") return success(`${harness.globalRoot}\n`);
      return success();
    };

    await expect(runSelfUpdate(harness)).resolves.toBe(0);

    expect(harness.invocations).toEqual([
      { command: "npm", arguments: ["view", `${PRODUCT_PACKAGE}@latest`, "version"], request: { captureStdout: true } },
      { command: "npm", arguments: ["root", "--global"], request: { captureStdout: true } },
      { command: "npm", arguments: installArguments("1.3.0"), request: { captureStdout: true } },
    ]);
    expect(harness.stdout.join("")).toBe("a1 update: 1.2.3 → 1.3.0\na1 updated successfully to 1.3.0\n");
    expect(harness.stderr).toEqual([]);
  });

  it("resolves the internal npm tag and presents it as the develop channel", async () => {
    const harness = createHarness({ current: "1.3.0-dev.0" });
    harness.fileSystem.realpath = async path => path;
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      if (arguments_[0] === "view") return success("1.3.0-dev.1\n");
      if (arguments_[0] === "root") return success(`${harness.globalRoot}\n`);
      return success();
    };

    await expect(runSelfUpdate({ ...harness, channel: "next" })).resolves.toBe(0);

    expect(harness.invocations).toEqual([
      { command: "npm", arguments: ["view", `${PRODUCT_PACKAGE}@next`, "version"], request: { captureStdout: true } },
      { command: "npm", arguments: ["root", "--global"], request: { captureStdout: true } },
      { command: "npm", arguments: installArguments("1.3.0-dev.1"), request: { captureStdout: true } },
    ]);
    expect(harness.stdout.join("")).toBe("a1 update: 1.3.0-dev.0 → 1.3.0-dev.1\na1 updated successfully to 1.3.0-dev.1\n");
  });

  it("installs the preview a development number names", async () => {
    const harness = createHarness({ current: "1.3.0-dev.106" });
    harness.fileSystem.realpath = async path => path;
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      if (arguments_[0] === "root") return success(harness.globalRoot + NEWLINE);
      return success();
    };
    const registry = published({ "1.2.9-dev.106": {}, "1.3.0-dev.107": {}, "1.3.0": {} });

    await expect(runSelfUpdate({ ...harness, fetcher: registry.fetcher, channel: "next", target: "107" })).resolves.toBe(0);

    // Invariant: the registry's published manifests are consulted rather than constructing a
    // version from the currently installed base.
    expect(registry.urls).toEqual(["https://registry.npmjs.org/%40timurproko%2Fa1"]);
    expect(harness.invocations.some(call => call.arguments.includes("versions"))).toBe(false);
    expect(harness.stdout.join("")).toContain("1.3.0-dev.106 → 1.3.0-dev.107");
  });

  it("resolves a development number by the pull request a published manifest records", async () => {
    const harness = createHarness({ current: "0.2.7-dev.835" });
    harness.fileSystem.realpath = async path => path;
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      if (arguments_[0] === "root") return success(harness.globalRoot + NEWLINE);
      return success();
    };
    const registry = published({ "0.2.7-dev.835": {}, "0.2.7-dev.1218": { publication: { pullRequest: 828, source: "a".repeat(40) } } });

    await expect(runSelfUpdate({ ...harness, fetcher: registry.fetcher, channel: "next", target: "828" })).resolves.toBe(0);
    expect(harness.stdout.join("")).toContain("0.2.7-dev.835 → 0.2.7-dev.1218");

    // Invariant: a preview published before pull requests were recorded is still named by its number.
    const older = createHarness({ current: "0.2.7-dev.1218" });
    older.fileSystem.realpath = async path => path;
    older.runner = harness.runner;
    await expect(runSelfUpdate({ ...older, fetcher: registry.fetcher, channel: "next", target: "835" })).resolves.toBe(0);
    expect(older.stdout.join("")).toContain("0.2.7-dev.1218 → 0.2.7-dev.835");
  });

  it("accepts a full preview version as well as a development number", async () => {
    const harness = createHarness({ current: "1.3.0-dev.106" });
    harness.fileSystem.realpath = async path => path;
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      if (arguments_[0] === "root") return success(harness.globalRoot + NEWLINE);
      return success();
    };

    await expect(runSelfUpdate({ ...harness, fetcher: published({ "1.3.0-dev.107": {} }).fetcher, channel: "next", target: "1.3.0-dev.107" })).resolves.toBe(0);
    expect(harness.stdout.join("")).toContain("→ 1.3.0-dev.107");
  });

  it("refuses a release named after the colon, pointing at the release command", async () => {
    const harness = createHarness({ current: "1.3.0-dev.0" });
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      return success();
    };

    await expect(runSelfUpdate({ ...harness, fetcher: published({ "1.3.0": {}, "1.3.0-dev.7eabe9e": {} }).fetcher, channel: "next", target: "1.3.0" })).resolves.toBe(1);

    expect(harness.stderr.join("")).toContain("1.3.0 is a release, not a preview");
    expect(harness.stderr.join("")).toContain("a1 update");
    expect(harness.invocations.some(call => call.arguments[0] === "install")).toBe(false);
  });
  it("refuses a development number that was never published, naming it", async () => {
    const harness = createHarness({ current: "1.3.0-dev.106" });
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      return success();
    };

    await expect(runSelfUpdate({ ...harness, fetcher: published({ "1.3.0-dev.106": {} }).fetcher, channel: "next", target: "107" })).resolves.toBe(1);

    expect(harness.stderr.join("")).toContain("published no preview for 107");
    // Invariant: nothing is installed when the target cannot be resolved.
    expect(harness.invocations.some(call => call.arguments[0] === "install")).toBe(false);
  });

  it("refuses a development number that names more than one preview", async () => {
    const harness = createHarness({ current: "1.3.0-dev.106" });
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      return success();
    };

    await expect(runSelfUpdate({ ...harness, fetcher: published({ "1.2.9-dev.107": {}, "1.3.0-dev.107": {} }).fetcher, channel: "next", target: "107" })).resolves.toBe(1);
    expect(harness.stderr.join("")).toContain("more than one preview");

    // Invariant: a number recorded by one manifest and trailing another version is ambiguous too.
    const mixed = createHarness({ current: "1.3.0-dev.106" });
    mixed.runner = harness.runner;
    await expect(runSelfUpdate({ ...mixed, fetcher: published({ "0.2.7-dev.828": {}, "0.3.0-dev.1300": { publication: { pullRequest: 828 } } }).fetcher, channel: "next", target: "828" })).resolves.toBe(1);
    expect(mixed.stderr.join("")).toContain("more than one preview for 828: 0.2.7-dev.828, 0.3.0-dev.1300");
  });

  it("reports a registry that cannot list its published manifests and installs nothing", async () => {
    const harness = createHarness({ current: "1.3.0-dev.106" });
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      return success();
    };

    await expect(runSelfUpdate({
      ...harness, channel: "next", target: "107",
      fetcher: async () => ({ ok: false, status: 503, text: async () => "" }),
    })).resolves.toBe(1);
    expect(harness.stderr.join("")).toContain("could not list the published versions: registry responded with status 503");
    expect(harness.invocations.some(call => call.arguments[0] === "install")).toBe(false);
  });

  it("forgets the startup release check after a successful update and keeps it after a refused one", async () => {
    const configDir = resolve(tmpdir(), "a1-update-test-config", `${process.pid}-${Date.now()}`);
    await mkdir(configDir, { recursive: true });
    const cache = resolve(configDir, "update-check.json");
    await writeFile(cache, JSON.stringify({ version: 1, channel: "development", latest: "1.3.0-dev.106", checkedAt: Date.now() }));
    const refused = createHarness({ current: "1.3.0-dev.106" });
    refused.runner = async (command, arguments_, request) => {
      refused.invocations.push({ command, arguments: arguments_, request });
      return success();
    };
    await expect(runSelfUpdate({
      ...refused, channel: "next", target: "107", fetcher: published({ "1.3.0-dev.106": {} }).fetcher,
      environment: { ...refused.environment, A1_CONFIG_DIR: configDir },
    })).resolves.toBe(1);
    await expect(readFile(cache, "utf8")).resolves.toContain("1.3.0-dev.106");

    const harness = createHarness({ current: "1.3.0-dev.106" });
    harness.fileSystem.realpath = async path => path;
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      if (arguments_[0] === "root") return success(harness.globalRoot + NEWLINE);
      return success();
    };
    await expect(runSelfUpdate({
      ...harness, channel: "next", target: "107", fetcher: published({ "1.3.0-dev.107": {} }).fetcher,
      environment: { ...harness.environment, A1_CONFIG_DIR: configDir },
    })).resolves.toBe(0);
    await expect(readFile(cache, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    await rm(configDir, { recursive: true, force: true });
  });

  it("rolls back a dead owner's transaction for another target before installing the requested preview", async () => {
    const dataDir = resolve(tmpdir(), "a1-update-test-dead-owner", `${process.pid}-${Date.now()}`);
    await mkdir(dataDir, { recursive: true });
    const harness = createHarness({ current: "0.2.7-dev.828" });
    harness.fileSystem.realpath = async path => path;
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      if (arguments_[0] === "root") return success(harness.globalRoot + NEWLINE);
      return success();
    };
    const durable = new UpdateTransactionStore(dataDir);
    await durable.begin({ channel: "next", targetVersion: "0.2.7-dev.835", packageRoot: harness.packageRoot, priorActiveReleaseId: null });
    await durable.advance("certified");
    await writeFile(resolve(dataDir, "update-execution.json"), JSON.stringify({
      schema: 1, ownerId: "dead-automatic-worker", pid: 2_000_000_000, pidStartIdentity: "gone",
      packageRoot: harness.packageRoot, channel: "next", targetVersion: "0.2.7-dev.835", mode: "automatic",
      acquiredAt: new Date(0).toISOString(),
    }));

    // Invariant: the durable journal in the data directory is the one the lease reconciles, so the
    // mocked journal is left out and the real store is used.
    const { transactionStore: _mockedJournal, ...durableHarness } = harness;
    await expect(runSelfUpdate({
      ...durableHarness, channel: "next", target: "828",
      fetcher: published({ "0.2.7-dev.828": {}, "0.2.7-dev.835": {} }).fetcher,
      environment: { A1_DATA_DIR: dataDir },
    })).resolves.toBe(0);

    expect(harness.stdout.join("")).toContain("a1 rolled back the interrupted 0.2.7-dev.835 update");
    expect(harness.stdout.join("")).toContain("a1 updated successfully to 0.2.7-dev.828");
    expect(harness.stderr.join("")).not.toContain("already in progress");
    // Invariant: the settled transaction and the dead lease are gone, so nothing blocks the next update.
    await expect(durable.read()).resolves.toBeNull();
    await expect(readFile(resolve(dataDir, "update-execution.json"), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    await rm(dataDir, { recursive: true, force: true });
  });
  it("settles a dead owner's committed transaction without rolling it back", async () => {
    const dataDir = resolve(tmpdir(), "a1-update-test-dead-committed", `${process.pid}-${Date.now()}`);
    await mkdir(dataDir, { recursive: true });
    const harness = createHarness({ current: "0.2.7-dev.828" });
    harness.fileSystem.realpath = async path => path;
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      if (arguments_[0] === "root") return success(harness.globalRoot + NEWLINE);
      return success();
    };
    const durable = new UpdateTransactionStore(dataDir);
    await durable.begin({ channel: "next", targetVersion: "0.2.7-dev.835", packageRoot: harness.packageRoot, priorActiveReleaseId: null });
    await durable.advance("active-reference-committed");
    await writeFile(resolve(dataDir, "update-execution.json"), JSON.stringify({
      schema: 1, ownerId: "dead-automatic-worker", pid: 2_000_000_000, pidStartIdentity: "gone",
      packageRoot: harness.packageRoot, channel: "next", targetVersion: "0.2.7-dev.835", mode: "automatic",
      acquiredAt: new Date(0).toISOString(),
    }));
    const rollback = vi.fn<UpdateInstaller["rollback"]>(async () => "rolled back");

    const { transactionStore: _mockedJournal, ...durableHarness } = harness;
    await expect(runSelfUpdate({
      ...durableHarness, channel: "next", target: "828",
      installer: fakeUpdateInstaller(() => harness.runner, { rollback }),
      fetcher: published({ "0.2.7-dev.828": {}, "0.2.7-dev.835": {} }).fetcher,
      environment: { A1_DATA_DIR: dataDir },
    })).resolves.toBe(0);

    expect(rollback).not.toHaveBeenCalled();
    expect(harness.stdout.join("")).toContain("a1 settled the interrupted 0.2.7-dev.835 update, which was already active");
    await expect(readFile(resolve(dataDir, "update-execution.json"), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    await rm(dataDir, { recursive: true, force: true });
  });
  it("prints the shortened no-change message when the target is already active", async () => {
    const harness = createHarness({ responses: [success("1.2.3\n"), success(`${resolve("fixtures", "global")}\n`)] });
    harness.lifecycle.targetIsActive = async () => true;

    await expect(runSelfUpdate({ ...harness, progress: true })).resolves.toBe(0);

    expect(harness.stdout.join("")).toBe("a1 update: 1.2.3 → 1.2.3\na1 is up to date — no update needed.\n");
    expect(harness.stderr).toEqual([]);
  });

  it("fails npm-authority preflight before progress or update lifecycle mutation", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`)] });
    const begin = vi.spyOn(harness.transactionStore, "begin");
    const finish = vi.spyOn(harness.transactionStore, "finish");
    const packageReplacement = vi.fn<UpdateInstaller["replacePackage"]>();

    await expect(runSelfUpdate({
      ...harness,
      progress: true,
      installer: fakeUpdateInstaller(() => harness.runner, {
        preflight: async () => { throw new Error("could not resolve npm's JavaScript entry for protected package replacement"); },
        replacePackage: packageReplacement,
      }),
    })).resolves.toBe(1);

    expect(begin).not.toHaveBeenCalled();
    expect(finish).not.toHaveBeenCalled();
    expect(packageReplacement).not.toHaveBeenCalled();
    expect(harness.lifecycleCalls).toEqual([]);
    expect(harness.stdout.join("")).toBe("a1 update: 1.2.3 → 1.3.0\n");
    expect(harness.stdout.join("")).not.toContain(RETURN);
    expect(harness.stderr.join("")).toContain("Nothing was changed");
    expect(harness.stderr.join("")).toContain("npm x -y -- @timurproko/a1-install");
    expect(harness.stderr.join("")).not.toContain("rolled back");
    expect(harness.stderr.join("")).not.toContain("Diagnostics:");
  });

  it("passes preflight npm authority into protected replacement", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`)] });
    const npmCli = resolve("fixtures", "active-node", "node_modules", "npm", "bin", "npm-cli.js");
    const packageReplacement = vi.fn<UpdateInstaller["replacePackage"]>(async () => replacementResult("test-update", 0));

    await expect(runSelfUpdate({
      ...harness,
      installer: fakeUpdateInstaller(() => harness.runner, { preflight: async () => npmCli, replacePackage: packageReplacement }),
    })).resolves.toBe(0);

    expect(packageReplacement).toHaveBeenCalledWith(expect.objectContaining({ npmCli }));
  });

  it("commits cleanup maintenance before reporting update success", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`), success(), success()] });
    const observations: string[] = [];

    await expect(runSelfUpdate({
      ...harness,
      installer: fakeUpdateInstaller(() => harness.runner, {
        maintenance: async () => { observations.push(`maintenance:${harness.stdout.join("").includes("updated successfully")}`); },
      }),
    })).resolves.toBe(0);

    expect(observations).toEqual(["maintenance:false"]);
    expect(harness.stdout.join("")).toContain("a1 updated successfully to 1.3.0");
  });

  it("keeps the update active through maintenance and publishes success only afterward", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`), success(), success()] });
    const observed: string[] = [];
    const finish = vi.spyOn(harness.transactionStore, "finish");

    await expect(runSelfUpdate({
      ...harness,
      installer: fakeUpdateInstaller(() => harness.runner, {
        maintenance: async () => {
          observed.push((await harness.transactionStore.read())!.status);
          expect(finish).not.toHaveBeenCalled();
        },
      }),
    })).resolves.toBe(0);

    expect(observed).toEqual(["active"]);
    expect(finish).toHaveBeenCalledWith("completed", null);
  });

  it("reports committed success with a warning and never rolls back when maintenance fails", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`), success(), success()] });
    const rollback = vi.fn<UpdateInstaller["rollback"]>(async () => "rolled back");
    await expect(runSelfUpdate({
      ...harness,
      installer: fakeUpdateInstaller(() => harness.runner, { rollback, maintenance: async () => { throw new Error("invalid release state"); } }),
    })).resolves.toBe(0);
    expect(rollback).not.toHaveBeenCalled();
    expect(harness.stdout.join("")).toContain("a1 updated successfully to 1.3.0");
    expect(harness.stderr.join("")).toContain("warning: release cleanup will retry: invalid release state");
    expect(await harness.transactionStore.read()).toBeNull();
  });

  it("leaves post-activation maintenance to a tree that activated itself", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`), success(), success()] });
    harness.lifecycle.activateInstalled = async (_path, _version, phase) => {
      for (const value of ["materialized", "certified", "active-reference-committed"] as const) await phase(value);
      return "delegated";
    };
    const maintenance = vi.fn<UpdateInstaller["maintenance"]>(async () => {});
    await expect(runSelfUpdate({ ...harness, installer: fakeUpdateInstaller(() => harness.runner, { maintenance }) })).resolves.toBe(0);
    expect(maintenance).not.toHaveBeenCalled();
    expect(harness.stdout.join("")).toContain("a1 updated successfully to 1.3.0");
    expect(harness.stderr.join("")).toBe("");
  });

  it("completes instead of rolling back when the activator fails after committing", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`), success(), success()] });
    harness.lifecycle.activateInstalled = async (_path, _version, phase) => {
      for (const value of ["materialized", "certified", "active-reference-committed"] as const) await phase(value);
      throw new Error("installed release activation exited with status 1");
    };
    const rollback = vi.fn<UpdateInstaller["rollback"]>(async () => "rolled back");
    await expect(runSelfUpdate({ ...harness, installer: fakeUpdateInstaller(() => harness.runner, { rollback }) })).resolves.toBe(0);
    expect(rollback).not.toHaveBeenCalled();
    expect(harness.stdout.join("")).toContain("a1 updated successfully to 1.3.0");
    expect(harness.stderr.join("")).toContain("warning: post-activation step failed: installed release activation exited with status 1");
  });

  it("does not roll back a committed activation when persisting its final phase is refused", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`), success()] });
    const advance = harness.transactionStore.advance.bind(harness.transactionStore);
    harness.transactionStore.advance = async phase => {
      if (phase === "active-reference-committed") throw new Error("journal rename EPERM after commit");
      return advance(phase);
    };
    const rollback = vi.fn<UpdateInstaller["rollback"]>(async () => "rolled back");
    await expect(runSelfUpdate({ ...harness, installer: fakeUpdateInstaller(() => harness.runner, { rollback }) })).resolves.toBe(0);
    expect(rollback).not.toHaveBeenCalled();
    expect(harness.stdout.join("")).toContain("updated successfully");
    expect(harness.stderr.join("")).toContain("journal rename EPERM after commit");
    expect((await harness.transactionStore.read())?.phase).toBe("certified");
  });

  it("retains recovery authority when committed journal settlement fails", async () => {
    const root = mkdtempSync(resolve(tmpdir(), "a1-update-retain-capsule-"));
    try {
      const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`)] });
      const capsulePath = resolve(root, "update-recovery", "test-update", "capsule.json");
      await mkdir(resolve(capsulePath, ".."), { recursive: true });
      await writeFile(capsulePath, "retained authority");
      harness.transactionStore.finish = async () => { throw new Error("journal settlement locked"); };
      const rollback = vi.fn<UpdateInstaller["rollback"]>(async () => "rolled back");
      await expect(runSelfUpdate({ ...harness, environment: { A1_DATA_DIR: root }, installer: fakeUpdateInstaller(() => harness.runner, {
        rollback,
        replacePackage: async input => {
          const result = replacementResult(input.transaction.transactionId, 0);
          await input.onRecoveryState({ ...result.recovery, capsulePath });
          return result;
        },
      }) })).resolves.toBe(0);
      expect(rollback).not.toHaveBeenCalled();
      expect(await readFile(capsulePath, "utf8")).toBe("retained authority");
      expect(harness.stderr.join("")).toContain("journal settlement locked");
    } finally { rmSync(root, { recursive: true, force: true }); }
  });

  it("does not race rollback or launcher restoration against an unsettled guardian", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`)] });
    const rollback = vi.fn<UpdateInstaller["rollback"]>(async () => "rolled back");
    const restoreLaunchers = vi.fn<UpdateInstaller["restoreLaunchers"]>(async () => {});
    await expect(runSelfUpdate({ ...harness, installer: fakeUpdateInstaller(() => harness.runner, {
      rollback, restoreLaunchers, replacePackage: async () => { throw new UpdateRecoveryPendingError(); },
    }) })).resolves.toBe(1);
    expect(rollback).not.toHaveBeenCalled();
    expect(restoreLaunchers).not.toHaveBeenCalled();
    expect(harness.stderr.join("")).toContain("no rollback was attempted");
  });

  it("does not mask the installation failure when failure-journal settlement is also refused", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`), { code: 77, stdout: "npm failed" }] });
    harness.transactionStore.finish = async () => { throw new Error("journal finish locked"); };
    await expect(runSelfUpdate(harness)).resolves.toBe(77);
    expect(harness.stderr.join("")).toContain("journal finish locked");
    expect(harness.stderr.join("")).toContain("update failed");
  });

  it("reports up to date when a settled failed update already activated its target", async () => {
    const harness = createHarness({ transactionPhase: "active-reference-committed", responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`)] });
    await harness.transactionStore.finish("failed", "invalid release state; rollback failed: invalid release state");
    harness.lifecycle.targetIsActive = async () => true;
    await expect(runSelfUpdate(harness)).resolves.toBe(0);
    expect(harness.lifecycleCalls).toEqual([]);
    expect(harness.invocations.some(call => call.arguments[0] === "install")).toBe(false);
    expect(harness.stdout.join("")).toContain("a1 is up to date — no update needed.");
    expect(await harness.transactionStore.read()).toBeNull();
  });

  it("resumes a certified transaction by activating again without reinstalling", async () => {
    const harness = createHarness({ transactionPhase: "certified", responses: [success(`${resolve("fixtures", "global")}\n`)] });

    await expect(runSelfUpdate({ ...harness, resolvedTarget: "1.3.0" })).resolves.toBe(0);
    expect(harness.lifecycleCalls).toEqual([`activate:${harness.packageRoot}:1.3.0`]);
    expect(harness.invocations.some(call => call.arguments[0] === "install")).toBe(false);
    expect(harness.stdout.join("")).toBe("a1 update: 1.2.3 → 1.3.0\na1 updated successfully to 1.3.0\n");
    expect(harness.stderr.join("")).toBe("");
    expect(await harness.transactionStore.read()).toBeNull();
  });

  it("resumes unfinished activation even if the target is already the active release", async () => {
    const harness = createHarness({ transactionPhase: "active-reference-committed", responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`), success()] });
    harness.lifecycle.targetIsActive = async () => true;
    await expect(runSelfUpdate(harness)).resolves.toBe(0);
    expect(harness.lifecycleCalls).toContain(`activate:${harness.packageRoot}:1.3.0`);
    expect(harness.stdout.join("")).not.toContain("no update needed");
  });

  it("does not roll back published success just because journal removal fails", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`), success(), success()] });
    harness.transactionStore.clearCompleted = async () => { throw new Error("sharing violation"); };
    await expect(runSelfUpdate(harness)).resolves.toBe(0);
    expect((await harness.transactionStore.read())?.status).toBe("completed");
  });

  it("replaces the package only through the installer's protected replacement", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`), success()] });
    const packageReplacement = vi.fn<UpdateInstaller["replacePackage"]>(async () => replacementResult("test-update", 0));

    await expect(runSelfUpdate({ ...harness, installer: fakeUpdateInstaller(() => harness.runner, { replacePackage: packageReplacement }) })).resolves.toBe(0);

    expect(packageReplacement).toHaveBeenCalledOnce();
    expect(harness.invocations.some(call => call.arguments[0] === "install")).toBe(false);
    expect(harness.stdout.join("")).toContain("updated successfully to 1.3.0");
  });

  it("acknowledges cancellation only after protected replacement restores a launcher", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`)] });
    const recovery = {
      capsulePath: resolve("fixtures", "data", "update-recovery", "test", "capsule.json"),
      status: "recovery-launcher" as const,
      guardianPid: 42,
      guardianStartIdentity: "42:start",
      cancellationRequested: true,
      launcherDisposition: "recovery" as const,
    };

    await expect(runSelfUpdate({
      ...harness,
      progress: true,
      installer: fakeUpdateInstaller(() => harness.runner, {
        replacePackage: async () => ({ ...replacementResult("test-update", null, "", "", "recovery-launcher", true), recovery }),
      }),
    })).resolves.toBe(130);

    expect(harness.stdout.join("")).not.toContain("updated successfully");
    expect(harness.stderr.join("")).toContain("update cancelled safely; the launcher is available");
    expect(harness.stdout.at(-1)).toBe(`${RETURN}${" ".repeat(44)}${RETURN}`);
    expect(harness.invocations.some(call => call.arguments[0] === "install")).toBe(false);
  });

  it("runs preflight, prior-release protection, replacement and maintenance in that order", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`), success()] });
    const steps: string[] = [];
    const base = fakeUpdateInstaller(() => harness.runner);
    const installer = fakeUpdateInstaller(() => harness.runner, {
      preflight: async root => { steps.push("preflight"); return await base.preflight(root); },
      protectPriorRelease: async root => { steps.push("protect"); return await base.protectPriorRelease(root); },
      replacePackage: async input => { steps.push("replace"); return await base.replacePackage(input); },
      maintenance: async () => { steps.push("maintenance"); },
    });

    await expect(runSelfUpdate({ ...harness, installer })).resolves.toBe(0);

    expect(steps).toEqual(["preflight", "protect", "replace", "maintenance"]);
  });

  it("rolls back to the prior release when activation fails after replacement", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`), success()] });
    harness.lifecycle.activateInstalled = async () => { throw new Error("activation refused"); };
    const rollback = vi.fn<UpdateInstaller["rollback"]>(async () => "rolled back");
    const finish = vi.spyOn(harness.transactionStore, "finish");
    const installer = fakeUpdateInstaller(() => harness.runner, {
      protectPriorRelease: async root => ({ ...(await fakeUpdateInstaller(() => harness.runner).protectPriorRelease(root)), priorActiveReleaseId: "prior-release" }),
      rollback,
    });

    await expect(runSelfUpdate({ ...harness, installer })).resolves.toBe(1);

    expect(rollback).toHaveBeenCalledWith("prior-release");
    expect(finish).toHaveBeenCalledWith("rolled-back", "activation refused; rolled back");
    expect(harness.stdout.join("")).not.toContain("updated successfully");
  });

  it("restores capsule-backed launchers before rolling back a failed activation", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`)] });
    harness.lifecycle.activateInstalled = async () => { throw new Error("activation failed"); };
    const steps: string[] = [];
    const installer = fakeUpdateInstaller(() => harness.runner, {
      replacePackage: async input => {
        const result = replacementResult(input.transaction.transactionId, 0);
        await input.onRecoveryState(result.recovery);
        return result;
      },
      restoreLaunchers: async transaction => { expect(transaction.recovery?.launcherDisposition).toBe("target"); steps.push("restore"); },
      rollback: async () => { steps.push("rollback"); return "rolled back"; },
    });
    await expect(runSelfUpdate({ ...harness, installer })).resolves.toBe(1);
    expect(steps).toEqual(["restore", "rollback"]);
  });

  it("fails safely when the activated startup graph cannot warm", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`), success(), success()] });
    harness.lifecycle.activateInstalled = async (_path, _version, phase) => {
      // Invariant: warmup precedes the commit, so its failure still restores the prior release.
      for (const value of ["materialized", "certified"] as const) await phase(value);
      throw new Error("immutable startup warmup failed");
    };

    await expect(runSelfUpdate({ ...harness, progress: true })).resolves.toBe(1);

    expect(harness.stdout.join("")).not.toContain("updated successfully");
    expect(harness.stdout.at(-1)).toBe(`${RETURN}${" ".repeat(44)}${RETURN}`);
    expect(harness.stderr.join("")).toContain("immutable startup warmup failed");
    expect(harness.stderr.join("")).toContain("Run a1 update to retry");
  });

  it("represents bounded warmup as a measured monotonic update phase", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`), success(), success()] });
    harness.lifecycle.activateInstalled = async (_path, _version, phase, _onMaterializing, onWarmup) => {
      for (const value of ["materialized", "certified", "active-reference-committed"] as const) await phase(value);
      onWarmup?.("started");
      onWarmup?.("completed");
    };
    let tick = 0;
    const phases: string[] = [];

    await expect(runSelfUpdate({
      ...harness,
      progress: true,
      now: () => { tick += 5; return tick; },
      onPhaseTiming: event => phases.push(event.phase),
    })).resolves.toBe(0);

    expect(phases).toContain("warmup");
    const percents = harness.stdout.join("").split("\r")
      .map(frame => /(\d+)%/.exec(frame)?.[1]).filter((value): value is string => value !== undefined).map(Number);
    expect(percents).toEqual([...percents].sort((left, right) => left - right));
  });

  it("binds the progress meter to the saved global A1 profile before updating", async () => {
    const home = mkdtempSync(resolve(tmpdir(), "a1-update-accent-"));
    try {
      const agent = resolve(home, ".a1", "agent");
      mkdirSync(agent, { recursive: true });
      writeFileSync(resolve(agent, "settings.json"), JSON.stringify({ [PRODUCT_IDENTITY.commandName]: { accentColor: "green" } }));
      const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`), success(), success()] });
      await expect(runSelfUpdate({
        ...harness,
        environment: { ...harness.environment, A1_PROFILE_HOME: home, COLORTERM: "truecolor" },
        progress: true,
      })).resolves.toBe(0);
      expect(harness.stdout.join("")).toContain(`${earlyAccentPalette("green").accent}━`);
      expect(harness.stdout.join("")).not.toContain(`${earlyAccentPalette("blue").accent}━`);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("uses the compact progress width beside the development update text", async () => {
    const harness = createHarness({
      current: "0.1.8-dev.322",
      responses: [success("0.1.8-dev.332\n"), success(`${resolve("fixtures", "global")}\n`), success(), success()],
    });

    await expect(runSelfUpdate({ ...harness, channel: "next", progress: true })).resolves.toBe(0);

    const text = harness.stdout.join("");
    const heading = text.split(NEWLINE)[0];
    const frames = harness.stdout.filter(frame => frame.startsWith(RETURN) && frame.includes("%"));
    expect(heading).toBe("a1 update: 0.1.8-dev.322 → 0.1.8-dev.332");
    expect(frames.length).toBeGreaterThan(0);
    for (const frame of frames) {
      const visible = stripVTControlCharacters(frame);
      // Invariant: every frame stays on one row, with no counts or extra percentage spacing.
      expect(visible).toMatch(/^\r━{38} \d+%$/);
      const bar = visible.slice(1, visible.indexOf(" "));
      expect(bar).toHaveLength(38);
      expect(frame.endsWith("\u001b[39m")).toBe(true);
    }
    expect(text).toContain(`${RETURN}${" ".repeat(44)}${RETURN}a1 updated successfully to`);
  });

  it("gives the progress row back to the line that says what was installed", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`), success(), success()] });

    await expect(runSelfUpdate({ ...harness, progress: true })).resolves.toBe(0);

    const text = harness.stdout.join("");
    expect(text).toContain("━");
    expect(text).not.toContain("─");
    // Invariant: the bar is erased rather than left completed, so what remains is the two
    // lines a reader keeps: what is being installed, and what now is.
    expect(text).not.toContain("100%");
    expect(rendered(text)).toEqual([
      "a1 update: 1.2.3 → 1.3.0",
      "a1 updated successfully to 1.3.0",
    ]);
  });

  it("creeps the progress bar between milestones while npm install runs", async () => {
    vi.useFakeTimers();
    try {
      const harness = createHarness();
      let installStarted!: () => void;
      let releaseInstall!: () => void;
      const started = new Promise<void>(resolvePromise => { installStarted = resolvePromise; });
      const gate = new Promise<void>(resolvePromise => { releaseInstall = resolvePromise; });
      harness.runner = async (command, arguments_, request) => {
        harness.invocations.push({ command, arguments: arguments_, request });
        if (arguments_[0] === "view") return success("1.3.0\n");
        if (arguments_[0] === "root") return success(`${harness.globalRoot}\n`);
        installStarted();
        await gate;
        return success();
      };

      const run = runSelfUpdate({ ...harness, progress: true });
      await started;
      await vi.advanceTimersByTimeAsync(10_000);
      releaseInstall();
      await expect(run).resolves.toBe(0);

      const percents = harness.stdout.join("").split("\r")
        .map(frame => /(\d+)%/.exec(frame)?.[1])
        .filter((value): value is string => value !== undefined)
        .map(Number);
      expect(percents.some(percent => percent > 15 && percent < 70)).toBe(true);
      expect(percents.at(-1)).toBeLessThan(100);
    } finally {
      vi.useRealTimers();
    }
  });

  it("moves the bar with the files being copied rather than parking until they are done", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`), success(), success()] });
    harness.lifecycle.activateInstalled = async (_path, _targetVersion, phase, onMaterializing) => {
      for (let file = 1; file <= 20; file += 1) onMaterializing?.({ completed: file, total: 20 });
      for (const value of ["materialized", "certified", "active-reference-committed"] as const) await phase(value);
    };

    await expect(runSelfUpdate({ ...harness, progress: true })).resolves.toBe(0);

    const percents = harness.stdout.join("").split("\r")
      .map(frame => /(\d+)%/.exec(frame)?.[1])
      .filter((value): value is string => value !== undefined)
      .map(Number);
    const copying = percents.filter(percent => percent > 78 && percent < 92);
    // Performance: several distinct readings across the copy span, not one jump over it.
    expect(new Set(copying).size).toBeGreaterThan(4);
    expect(percents).toEqual([...percents].sort((left, right) => left - right));
    expect(percents.at(-1)).toBeLessThan(100);
  });

  it("never settles on a milestone it has not reached, so arriving at one is visible", async () => {
    vi.useFakeTimers();
    try {
      const harness = createHarness();
      let installStarted!: () => void;
      let releaseInstall!: () => void;
      const started = new Promise<void>(resolvePromise => { installStarted = resolvePromise; });
      const gate = new Promise<void>(resolvePromise => { releaseInstall = resolvePromise; });
      harness.runner = async (command, arguments_, request) => {
        harness.invocations.push({ command, arguments: arguments_, request });
        if (arguments_[0] === "view") return success("1.3.0\n");
        if (arguments_[0] === "root") return success(`${harness.globalRoot}\n`);
        installStarted();
        await gate;
        return success();
      };

      const run = runSelfUpdate({ ...harness, progress: true });
      await started;
      await vi.advanceTimersByTimeAsync(600_000);
      const duringInstall = harness.stdout.join("").split("\r")
        .map(frame => /(\d+)%/.exec(frame)?.[1])
        .filter((value): value is string => value !== undefined)
        .map(Number);
      expect(Math.max(...duringInstall)).toBeLessThan(70);

      releaseInstall();
      await expect(run).resolves.toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("activates an installation resumed after interruption without reinstalling", async () => {
    const harness = createHarness({
      responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`), success()],
      transactionPhase: "package-installed",
    });

    await expect(runSelfUpdate(harness)).resolves.toBe(0);

    expect(harness.invocations).toEqual([
      { command: "npm", arguments: ["view", `${PRODUCT_PACKAGE}@latest`, "version"], request: { captureStdout: true } },
      { command: "npm", arguments: ["root", "--global"], request: { captureStdout: true } },
    ]);
    expect(harness.lifecycleCalls).toEqual([
      `activate:${harness.packageRoot}:1.3.0`,
    ]);
    expect(harness.stdout.join("")).toBe("a1 update: 1.2.3 → 1.3.0\na1 updated successfully to 1.3.0\n");
  });

  it("records deterministic timing for every completed update phase", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`), success(), success()] });
    let tick = 0;
    const timings: Array<{ phase: string; durationMs: number }> = [];

    await expect(runSelfUpdate({
      ...harness,
      now: () => { tick += 5; return tick; },
      onPhaseTiming: event => timings.push(event),
    })).resolves.toBe(0);

    expect(timings.map(event => event.phase)).toEqual([
      "package-version",
      "target-resolution",
      "global-root",
      "ownership-release",
      "npm-install",
      "materialized",
      "certified",
      "active-reference-committed",
      "transaction-complete",
    ]);
    expect(timings.every(event => event.durationMs === 5)).toBe(true);
  });

  it("updates the invoked installation under a confirmed non-default npm prefix", async () => {
    const activePrefix = resolve("fixtures", "active-fnm-prefix");
    const activeRoot = globalRootForPrefix(activePrefix);
    const installedPrefix = resolve("fixtures", "legacy-prefix");
    const installedRoot = globalRootForPrefix(installedPrefix);
    const packageRoot = resolve(installedRoot, "@timurproko", "a1");
    const harness = createHarness({ packageRoot, globalRoot: activeRoot });
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      if (arguments_[0] === "view") return success("1.3.0\n");
      if (arguments_[0] === "root" && arguments_.includes("--prefix")) return success(`${installedRoot}\n`);
      if (arguments_[0] === "root") return success(`${activeRoot}\n`);
      return success();
    };

    await expect(runSelfUpdate(harness)).resolves.toBe(0);

    expect(harness.invocations).toEqual([
      { command: "npm", arguments: ["view", `${PRODUCT_PACKAGE}@latest`, "version"], request: { captureStdout: true } },
      { command: "npm", arguments: ["root", "--global"], request: { captureStdout: true } },
      { command: "npm", arguments: ["root", "--global", "--prefix", installedPrefix], request: { captureStdout: true } },
      { command: "npm", arguments: installArguments("1.3.0", installedRoot), request: { captureStdout: true } },
    ]);
    expect(harness.lifecycleCalls).toContain(`unlock:${packageRoot}`);
    expect(harness.lifecycleCalls).toContain(`activate:${packageRoot}:1.3.0`);
    expect(harness.stderr).toEqual([]);
  });

  it.runIf(process.platform !== "win32")("updates a per-user ~/.local installation whose npm launcher is a symlink to the package entry", async () => {
    const activeRoot = globalRootForPrefix(resolve("fixtures", "root-owned-prefix"));
    const userPrefix = resolve("fixtures", "home", ".local");
    const userRoot = globalRootForPrefix(userPrefix);
    const packageRoot = resolve(userRoot, "@timurproko", "a1");
    const entry = resolve(packageRoot, "bin", "cli.js");
    const harness = createHarness({ packageRoot, globalRoot: activeRoot });
    harness.fileSystem.lstat = async () => ({ mode: 0o777, isFile: () => false, isSymbolicLink: () => true });
    harness.fileSystem.realpath = async path => resolve(path) === resolve(userPrefix, "bin", "a1") ? entry : resolve(path);
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      if (arguments_[0] === "view") return success("1.3.0\n");
      if (arguments_[0] === "root" && arguments_.includes("--prefix")) return success(`${userRoot}\n`);
      if (arguments_[0] === "root") return success(`${activeRoot}\n`);
      return success();
    };

    await expect(runSelfUpdate(harness)).resolves.toBe(0);

    expect(harness.invocations.find(call => call.arguments[0] === "install")?.arguments).toEqual(installArguments("1.3.0", userRoot));
    expect(harness.stderr).toEqual([]);
  });

  it.each(["missing", "symlinked", "wrong-target"] as const)("refuses a non-default npm-shaped package with a %s launcher set", async fault => {
    const activeRoot = globalRootForPrefix(resolve("fixtures", "active-prefix"));
    const installedPrefix = resolve("fixtures", `lookalike-${fault}-prefix`);
    const installedRoot = globalRootForPrefix(installedPrefix);
    const harness = createHarness({
      packageRoot: resolve(installedRoot, "@timurproko", "a1"),
      globalRoot: activeRoot,
    });
    if (fault === "missing") harness.fileSystem.lstat = async () => { throw new Error("missing launcher"); };
    if (fault === "symlinked") harness.fileSystem.lstat = async () => ({ mode: 0o755, isFile: () => false, isSymbolicLink: () => true });
    if (fault === "wrong-target") {
      const readPackage = harness.fileSystem.readFile;
      harness.fileSystem.readFile = async path => path.endsWith("package.json") ? await readPackage(path) : "node_modules/@example/other/bin/cli.js";
    }
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      if (arguments_[0] === "view") return success("2.0.0\n");
      if (arguments_[0] === "root" && arguments_.includes("--prefix")) return success(`${installedRoot}\n`);
      return success(`${activeRoot}\n`);
    };

    await expect(runSelfUpdate(harness)).resolves.toBe(1);

    expect(harness.invocations).toHaveLength(3);
    expect(harness.invocations.some(call => call.arguments[0] === "install")).toBe(false);
    expect(harness.stderr.join("")).toContain("could not be verified as an npm-managed");
  });

  it("refuses an npm link whose package canonicalizes outside the active global root", async () => {
    const lexicalPackageRoot = resolve(TEST_GLOBAL_ROOT, "@timurproko", "a1");
    const linkedCheckout = resolve("fixtures", "linked-checkout");
    const harness = createHarness({ packageRoot: lexicalPackageRoot });
    harness.fileSystem.realpath = async path => resolve(path) === lexicalPackageRoot ? linkedCheckout : resolve(path);
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      return arguments_[0] === "view" ? success("2.0.0\n") : success(`${TEST_GLOBAL_ROOT}\n`);
    };

    await expect(runSelfUpdate(harness)).resolves.toBe(1);

    expect(harness.invocations).toHaveLength(2);
    expect(harness.invocations.some(call => call.arguments[0] === "install")).toBe(false);
    expect(harness.stderr.join("")).toContain("could not be verified as an npm-managed");
  });

  it("refuses an unmanaged checkout and prints the pinned fallback", async () => {
    const harness = createHarness({
      packageRoot: resolve("fixtures", "checkout"),
      globalRoot: resolve("fixtures", "global"),
    });
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      return arguments_[0] === "view" ? success("2.0.0\n") : success(`${harness.globalRoot}\n`);
    };

    await expect(runSelfUpdate(harness)).resolves.toBe(1);

    expect(harness.invocations).toHaveLength(2);
    expect(harness.stderr.join("")).toContain("could not be verified as an npm-managed");
    expect(harness.stderr.join("")).toContain(`npm install --global ${PRODUCT_PACKAGE}`);
    expect(harness.stderr.join("")).not.toContain("taskkill");
  });

  it("rejects a malformed running package version before invoking npm", async () => {
    const harness = createHarness({ current: "not-semver" });

    await expect(runSelfUpdate(harness)).resolves.toBe(1);

    expect(harness.invocations).toEqual([]);
    expect(harness.stderr.join("")).toContain("could not read its running package version");
  });

  it("rejects malformed npm version output", async () => {
    const harness = createHarness({ responses: [success("definitely-latest\n")] });

    await expect(runSelfUpdate(harness)).resolves.toBe(1);

    expect(harness.stderr.join("")).toContain("malformed release channel version");
    expect(harness.invocations).toHaveLength(1);
  });

  it("propagates registry lookup failure status", async () => {
    const harness = createHarness({ responses: [{ code: 23, stdout: "" }] });

    await expect(runSelfUpdate(harness)).resolves.toBe(23);

    expect(harness.stderr.join("")).toContain("query the npm release channel");
    expect(harness.stderr.join("")).toContain("status 23");
    expect(harness.stderr.join("")).not.toContain("Review npm's diagnostics above");
  });

  it("shows what npm said only with the failure it explains", async () => {
    const harness = createHarness({ responses: [{ code: 23, stdout: "", stderr: "npm ERR! code E404\nnpm ERR! 404 Not Found\n" }] });

    await expect(runSelfUpdate(harness)).resolves.toBe(23);

    const stderr = harness.stderr.join("");
    expect(stderr.indexOf("npm ERR! 404 Not Found")).toBeLessThan(stderr.indexOf("status 23"));
    expect(stderr).toContain("Review npm's diagnostics above");
  });

  it("keeps a successful child's stderr off the terminal", async () => {
    const latest = "1.3.0";
    const harness = createHarness({ responses: [
      { code: 0, stdout: `${latest}\n`, stderr: "npm notice New major version of npm available!\n" },
      { code: 0, stdout: `${resolve("fixtures", "global")}\n`, stderr: "npm warn config prefix\n" },
      { code: 0, stdout: "", stderr: "npm warn deprecated something@1.0.0\n" },
    ] });

    await expect(runSelfUpdate(harness)).resolves.toBe(0);

    expect(harness.stderr).toEqual([]);
    expect(harness.stdout.join("")).toContain(`updated successfully to ${latest}`);
  });

  it("prints the failed installation's own text before the failure line", async () => {
    const harness = createHarness();
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      if (arguments_[0] === "view") return success("1.3.0\n");
      if (arguments_[0] === "root") return success(`${harness.globalRoot}\n`);
      return { code: 77, stdout: "npm ERR! EACCES\n", stderr: "npm ERR! permission denied\n" };
    };

    await expect(runSelfUpdate(harness)).resolves.toBe(77);

    const stderr = harness.stderr.join("");
    expect(stderr).toContain("npm ERR! EACCES\nnpm ERR! permission denied\n");
    expect(stderr.indexOf("permission denied")).toBeLessThan(stderr.indexOf("update failed"));
  });

  it("reports protected replacement text only when nothing was installed", async () => {
    const result = (outcome: "installed" | "recovery-launcher") => replacementResult(
      "test-update", outcome === "installed" ? 0 : 1, "npm progress line\n", "npm warn something\n", outcome,
    );
    const installed = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`), success()] });
    await expect(runSelfUpdate({ ...installed, installer: fakeUpdateInstaller(() => installed.runner, { replacePackage: async () => result("installed") }) })).resolves.toBe(0);
    expect(installed.stderr).toEqual([]);

    const failed = createHarness({ responses: [success("1.3.0\n"), success(`${resolve("fixtures", "global")}\n`)] });
    await expect(runSelfUpdate({ ...failed, installer: fakeUpdateInstaller(() => failed.runner, { replacePackage: async () => result("recovery-launcher") }) })).resolves.toBe(1);
    expect(failed.stderr.join("")).toContain("npm progress line\nnpm warn something\n");
    expect(failed.stderr.join("")).toContain("update failed");
  });

  it("reports npm startup failures", async () => {
    const harness = createHarness({ responses: [new Error("spawn npm ENOENT")] });

    await expect(runSelfUpdate(harness)).resolves.toBe(1);

    expect(harness.stderr.join("")).toContain("could not execute npm");
    expect(harness.stderr.join("")).toContain("spawn npm ENOENT");
  });

  it("reports global-root lookup failures without attempting installation", async () => {
    const harness = createHarness({ responses: [success("1.3.0\n"), { code: 9, stdout: "" }] });

    await expect(runSelfUpdate(harness)).resolves.toBe(9);

    expect(harness.invocations).toHaveLength(2);
    expect(harness.stderr.join("")).toContain("resolve npm's global package root");
  });

  it("reports canonicalization failures", async () => {
    const harness = createHarness();
    harness.runner = async (_command, arguments_) => arguments_[0] === "view"
      ? success("1.3.0\n")
      : success(`${harness.globalRoot}\n`);
    harness.fileSystem.realpath = async () => { throw new Error("realpath denied"); };

    await expect(runSelfUpdate(harness)).resolves.toBe(1);

    expect(harness.stderr.join("")).toContain("could not canonicalize");
    expect(harness.stderr.join("")).toContain("realpath denied");
  });

  it("propagates installation failure and preserves the exact fallback", async () => {
    const harness = createHarness();
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      if (arguments_[0] === "view") return success("1.3.0\n");
      if (arguments_[0] === "root") return success(`${harness.globalRoot}\n`);
      return { code: 77, stdout: "" };
    };

    await expect(runSelfUpdate(harness)).resolves.toBe(77);

    expect(harness.stderr.join("")).toContain("update failed");
    expect(harness.stderr.join("")).toContain("Details:");
  });

  it("reports a replacement that could not start as a failed update", async () => {
    const harness = createHarness();
    harness.runner = async (command, arguments_, request) => {
      harness.invocations.push({ command, arguments: arguments_, request });
      if (arguments_[0] === "view") return success("1.3.0\n");
      if (arguments_[0] === "root") return success(`${harness.globalRoot}\n`);
      throw new Error("permission denied while spawning npm");
    };

    await expect(runSelfUpdate(harness)).resolves.toBe(1);

    expect(harness.stderr.join("")).toContain("update failed: permission denied while spawning npm");
    expect(harness.stderr.join("")).toContain("Run a1 update to retry");
  });
});

describe("update child processes", () => {
  const runner = createNpmProcessRunner();
  const script = (source: string) => [process.execPath, ["-e", source], { captureStdout: true }] as const;

  it("captures a child's stderr with its exit status instead of sharing the terminal", async () => {
    await expect(runner(...script("console.log('out'); console.error('npm ERR! boom'); process.exit(3)")))
      .resolves.toEqual({ code: 3, stdout: "out\n", stderr: "npm ERR! boom\n" });
  });

  it("keeps a successful child's stderr as a result, not as output", async () => {
    await expect(runner(...script("console.error('npm notice'); process.exit(0)")))
      .resolves.toEqual({ code: 0, stdout: "", stderr: "npm notice\n" });
  });

  it("lets an older updater run the retired proxy sync entry without a word", async () => {
    // Compatibility: updaters before 0.1.8-dev.479 run this entry from the installed tree.
    const entry = resolve(import.meta.dirname, "..", "..", "..", "bin", "sync-pi-tui-proxy.js");

    await expect(runner(process.execPath, [entry], { captureStdout: true })).resolves.toEqual({ code: 0, stdout: "", stderr: "" });
  });

  it("bounds the diagnostics it keeps to the tail of what the child wrote", async () => {
    const result = await runner(...script(`process.stderr.write('a'.repeat(${8_000}) + 'tail'); process.exit(1)`));

    expect(result.stderr).toHaveLength(8_000);
    expect(result.stderr?.endsWith("tail")).toBe(true);
  });

  it.runIf(process.platform === "win32")("asks the real npm for its global root from a folder whose node_modules holds no npm", async () => {
    // Platform: cross-spawn 7.1.1 started npm.cmd by its bare quoted name, so cmd.exe gave the batch
    // file the working folder as its own and npm.cmd looked for npm under that folder's node_modules.
    // The updater runs from wherever the person is, so this folder has a node_modules without npm.
    const folder = mkdtempSync(resolve(tmpdir(), "a1-update-npm-"));
    mkdirSync(resolve(folder, "node_modules", "unrelated"), { recursive: true });
    const previous = process.cwd();
    process.chdir(folder);
    try {
      const result = await createNpmProcessRunner("win32")("npm", ["root", "--global"], { captureStdout: true });

      expect(result).toEqual({ code: 0, stdout: expect.stringMatching(/\\node_modules\r?\n$/), stderr: expect.any(String) });
    } finally {
      process.chdir(previous);
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it.runIf(process.platform === "win32")("reports a program that does not exist as a spawn failure the updater can name", async () => {
    // Platform: cross-spawn 8 leaves a missing program's ENOENT to Node, so the updater's runner rejects with that code.
    await expect(createNpmProcessRunner("win32")("a1-missing-program-for-test", [], { captureStdout: true }))
      .rejects.toMatchObject({ code: "ENOENT" });
  });
});
