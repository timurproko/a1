import { dirname, posix } from "node:path";
import { PROHIBITED_STARTUP_ENTRIES } from "./startup-graph-policy.mjs";

export const PROJECT_OWNERS = Object.freeze({
  "product-identity": Object.freeze({ id: "product-identity", layer: "foundation", sourceRoot: "src", testRoot: "test/product-identity", publicEntry: "src/product-identity.ts", mayImport: Object.freeze([]) }),
  cli: owner("cli", "entry", "src/cli", "test/cli", ["launch", "release", "agent-engine-contracts", "owned-ui-contracts", "lifecycle", "launch-context", "application-settings", "integration-api"]),
  composition: owner("composition", "entry", "src/composition", "test/composition", ["agent-engine-contracts", "presentation-contracts", "owned-ui-contracts", "owned-ui-settings", "lifecycle", "release", "pi-engine-adapter", "pi-component-adapter", "pi-tui-runtime-adapter", "pi-session-presenters", "session-shell", "ui-apps", "ui-components", "owned-ui", "prompt-history", "prompt-suggestions", "session-naming", "launch", "terminal-cleanup", "launch-context", "application-settings", "integration-api"]),
  "session-shell": owner("session-shell", "app", "src/app/session-shell", "test/app/session-shell", [
    "owned-ui-contracts", "agent-engine-contracts", "presentation-contracts", "ui-components", "ui-apps", "owned-ui-settings",
    "terminal-cleanup", "owned-ui", "prompt-history", "prompt-suggestions", "launch",
  ]),
  launch: owner("launch", "feature", "src/features/launch", "test/features/launch", ["lifecycle", "owned-ui-contracts", "launch-context"]),
  "owned-ui": owner("owned-ui", "feature", "src/features/owned-ui", "test/features/owned-ui", [
    "owned-ui-contracts", "owned-ui-settings", "ui-components", "ui-apps", "agent-engine-contracts", "presentation-contracts", "startup", "terminal-cleanup",
  ]),
  "session-naming": owner("session-naming", "feature", "src/features/session-naming", "test/features/session-naming", ["owned-ui-contracts"]),
  "prompt-suggestions": owner("prompt-suggestions", "feature", "src/features/prompt-suggestions", "test/features/prompt-suggestions", ["owned-ui-contracts"]),
  "prompt-history": owner("prompt-history", "feature", "src/features/prompt-history", "test/features/prompt-history", ["owned-ui-contracts"]),
  "terminal-cleanup": owner("terminal-cleanup", "foundation", "src/foundation/terminal-cleanup", "test/foundation/terminal-cleanup", []),
  "launch-context": owner("launch-context", "foundation", "src/foundation/launch-context", "test/foundation/launch-context", []),
  "session-writer-lock": owner("session-writer-lock", "foundation", "src/foundation/session-writer-lock", "test/foundation/session-writer-lock", ["product-identity"]),
  startup: owner("startup", "foundation", "src/foundation/startup", "test/foundation/startup", ["launch-context"]),
  lifecycle: owner("lifecycle", "foundation", "src/foundation/lifecycle", "test/foundation/lifecycle", ["agent-engine-contracts"]),
  release: owner("release", "foundation", "src/foundation/release", "test/foundation/release", ["lifecycle", "startup", "terminal-cleanup", "launch-context", "presentation-contracts"]),
  "owned-ui-contracts": owner("owned-ui-contracts", "foundation", "src/contracts/owned-ui", "test/contracts/owned-ui", []),
  "ui-components": owner("ui-components", "foundation", "src/ui/components", "test/ui/components", ["presentation-contracts"]),
  "ui-apps": owner("ui-apps", "foundation", "src/ui/apps", "test/ui/apps", ["ui-components"]),
  "application-settings": owner("application-settings", "app", "src/app/settings", "test/app/settings", ["agent-engine-contracts", "owned-ui-contracts", "presentation-contracts"]),
  "integration-api": owner("integration-api", "feature", "src/features/integration-api", "test/features/integration-api", ["application-settings"]),
  "owned-ui-settings": owner("owned-ui-settings", "foundation", "src/ui/settings", "test/ui/settings", ["application-settings", "agent-engine-contracts", "owned-ui-contracts", "presentation-contracts"]),
  "agent-engine-contracts": owner("agent-engine-contracts", "foundation", "src/contracts/agent-engine", "test/contracts/agent-engine", []),
  "presentation-contracts": owner("presentation-contracts", "foundation", "src/contracts/presentation", "test/contracts/presentation", []),
  "pi-engine-adapter": owner("pi-engine-adapter", "foundation", "src/integrations/pi/engine", "test/integrations/pi/engine", ["owned-ui-contracts", "agent-engine-contracts", "startup", "session-writer-lock", "launch-context", "lifecycle"]),
  "pi-component-adapter": owner("pi-component-adapter", "foundation", "src/integrations/pi/components", "test/integrations/pi/components", ["owned-ui-contracts", "presentation-contracts", "ui-components"]),
  "pi-tui-runtime-adapter": owner("pi-tui-runtime-adapter", "foundation", "src/integrations/pi/tui-runtime", "test/integrations/pi/tui-runtime", ["presentation-contracts", "terminal-cleanup"]),
  "pi-session-presenters": owner("pi-session-presenters", "foundation", "src/integrations/pi/session-presenters", "test/integrations/pi/session-presenters", [
    "owned-ui-contracts", "presentation-contracts", "pi-engine-adapter", "pi-component-adapter", "pi-tui-runtime-adapter",
  ]),
});

export const TEST_OWNERS = Object.freeze({
  ...Object.fromEntries(Object.values(PROJECT_OWNERS).map(value => [value.id, value.testRoot])),
  "repository-governance": "test/repository-governance",
});

export function inspectProjectOwnerLayout(paths) {
  const files = new Set(paths.map(normalize));
  const errors = [];
  for (const owner of Object.values(PROJECT_OWNERS)) {
    if (![...files].some(path => path.startsWith(`${owner.sourceRoot}/`))) {
      errors.push(`${owner.id}: declared source root has no files (${owner.sourceRoot})`);
    }
    if (!files.has(owner.publicEntry)) {
      errors.push(`${owner.id}: declared public entry is missing (${owner.publicEntry})`);
    }
    if (![...files].some(path => path.startsWith(`${owner.testRoot}/`))) {
      errors.push(`${owner.id}: declared test root has no files (${owner.testRoot})`);
    }
  }
  return errors;
}

/**
 * Only the composition root may reach past a provider's public entry. The one other case is a module on the eager
 * startup path importing a leaf of a provider whose public entry is a prohibited startup entry: loading that barrel
 * would pull the provider's whole graph into startup, so the leaf import is the lean choice, not a shortcut.
 */
const DEEP_IMPORT_OWNER = "composition";

export function inspectProjectStructureImports(files, startupModules = new Set()) {
  const errors = [];
  for (const [rawPath, source] of Object.entries(files)) {
    const path = normalize(rawPath);
    const consumer = projectOwnerForPath(path);
    if (!consumer) continue;
    if (path === consumer.publicEntry && /^export \* from /m.test(source)) {
      errors.push(`${path}: public entry must list its named exports rather than re-export a whole module`);
    }
    for (const record of importRecords(source)) {
      const specifier = record.specifier;
      if (!specifier.startsWith(".")) continue;
      const targetPath = resolveTypeScriptImport(path, specifier);
      const provider = projectOwnerForPath(targetPath);
      if (!provider) {
        errors.push(`${path}: relative import '${specifier}' resolves outside a declared production owner (${targetPath})`);
        continue;
      }
      if (provider.id === consumer.id) continue;
      const sharedPiStartupBoundary = targetPath === "src/integrations/pi/startup-public.ts"
        && (consumer.id === "pi-engine-adapter" || consumer.id === "pi-component-adapter");
      if (!sharedPiStartupBoundary && provider.id !== "product-identity" && !consumer.mayImport.includes(provider.id)) {
        errors.push(`${path}: ${consumer.id} may not import ${provider.id} (${specifier})`);
        continue;
      }
      const startupLeaf = startupModules.has(path) && PROHIBITED_STARTUP_ENTRIES.has(provider.publicEntry);
      if (!sharedPiStartupBoundary && targetPath !== provider.publicEntry && consumer.id !== DEEP_IMPORT_OWNER && !startupLeaf) {
        errors.push(`${path}: cross-owner import '${specifier}' must use ${provider.publicEntry}`);
      }
    }
  }
  return errors;
}

export function inspectPiFeatureBoundaryImports(files) {
  const errors = [];
  for (const [rawPath, source] of Object.entries(files)) {
    const path = normalize(rawPath);
    if (!path.startsWith("src/features/")) continue;
    for (const record of importRecords(source)) {
      const imported = record.clause ?? "";
      if (/^@earendil-works\/pi-/.test(record.specifier)) {
        errors.push(`${path}: feature may not import Pi package '${record.specifier}'; inject a vendor-neutral A1 port`);
      } else if (/(?:integrations\/pi\/(?:engine|components|tui-runtime)|app\/session-shell)\//.test(record.specifier)) {
        errors.push(`${path}: feature may not import concrete Pi adapter '${record.specifier}'; inject a vendor-neutral A1 port`);
      } else if (/\b(?:create|render)Pi[A-Z][A-Za-z0-9_$]*\b/.test(imported)) {
        const factory = imported.match(/\b(?:create|render)Pi[A-Z][A-Za-z0-9_$]*\b/)?.[0];
        errors.push(`${path}: feature may not import Pi component factory '${factory}'; inject a vendor-neutral presentation port`);
      } else if (/\bPi[A-Z][A-Za-z0-9_$]*(?:Contract|Port|Adapter|Runtime|Session|Component|Factory)\b/.test(imported)) {
        const contract = imported.match(/\bPi[A-Z][A-Za-z0-9_$]*(?:Contract|Port|Adapter|Runtime|Session|Component|Factory)\b/)?.[0];
        errors.push(`${path}: feature may not import Pi-named contract '${contract}'; use a vendor-neutral A1-owned contract`);
      }
    }
  }
  return errors;
}

/**
 * The layer boundaries that hold regardless of the owner DAG: contracts import nothing, vendor-neutral UI
 * components import only contracts, only the Pi adapters (and the shipped `bin/` entries, checked elsewhere)
 * import the pinned Pi packages, and the application layer reaches the engine through the declared
 * `OwnedUiSessionBackend` port rather than the `PiEngineAdapter` class, and Pi engine objects only through
 * the session presenters port.
 */
export function inspectLayerBoundaries(files) {
  const errors = [];
  for (const [rawPath, source] of Object.entries(files)) {
    const path = normalize(rawPath);
    if (!path.startsWith("src/")) continue;
    const consumer = projectOwnerForPath(path);
    for (const record of importRecords(source)) {
      const specifier = record.specifier;
      const relativeTarget = specifier.startsWith(".") ? resolveTypeScriptImport(path, specifier) : null;
      const provider = relativeTarget === null ? null : projectOwnerForPath(relativeTarget);
      const withinOwner = consumer !== null && provider !== null && provider.id === consumer.id;
      if (path.startsWith("src/contracts/") && !withinOwner) {
        errors.push(`${path}: contracts import nothing ('${specifier}')`);
      } else if (path.startsWith("src/ui/components/") && !withinOwner && !(relativeTarget !== null && /^src\/contracts\/[a-z-]+\/index\.ts$/.test(relativeTarget))) {
        errors.push(`${path}: ui/components import only contracts ('${specifier}')`);
      } else if (/^@earendil-works\//.test(specifier) && !path.startsWith("src/integrations/pi/")) {
        errors.push(`${path}: only the Pi adapters import '${specifier}'`);
      } else if (path.startsWith("src/app/") && relativeTarget?.startsWith("src/integrations/pi/")) {
        errors.push(`${path}: the application layer reaches Pi only through the owned-UI and presentation contracts ('${specifier}')`);
      }
    }
  }
  return errors;
}

export function projectOwnerForPath(path) {
  const normalized = normalize(path);
  if (normalized === "src/product-identity.ts" || normalized === "src/product-identity.json") return PROJECT_OWNERS["product-identity"];
  if (normalized === "src/integrations/pi/startup-public.ts") return PROJECT_OWNERS["pi-engine-adapter"];
  return Object.values(PROJECT_OWNERS)
    .filter(value => value.id !== "product-identity")
    .find(value => normalized === value.sourceRoot || normalized.startsWith(`${value.sourceRoot}/`)) ?? null;
}

export function testOwnerForPath(path) {
  const normalized = normalize(path);
  return Object.entries(TEST_OWNERS).find(([, root]) => normalized === root || normalized.startsWith(`${root}/`))?.[0] ?? null;
}

function owner(id, layer, sourceRoot, testRoot, mayImport) {
  return Object.freeze({ id, layer, sourceRoot, testRoot, publicEntry: `${sourceRoot}/index.ts`, mayImport: Object.freeze(mayImport) });
}

function importRecords(source) {
  const records = [];
  for (const match of source.matchAll(/\bimport\s+(type\s+)?([^;]+?)\s+from\s+(["'])([^"']+)\3\s*;?/g)) {
    records.push({ clause: match[2], specifier: match[4], statement: match[0] });
  }
  for (const match of source.matchAll(/\bimport\s*\(\s*(["'])([^"']+)\1\s*\)/g)) {
    records.push({ clause: null, specifier: match[2], statement: match[0] });
  }
  return records;
}

/**
 * Every exported value under `src/` has a production consumer: a file under `src/`, `bin/`, or `scripts/`
 * that names it and imports its module. Owner public entries (`index.ts`), declared entry modules, and copied
 * upstream sources are exempt. Types are exempt because exported signatures must name them; a value only tests
 * read belongs private, with the tests on the public entry.
 */
export function inspectExportConsumers(files, consumers = {}, exemptModules = []) {
  const exempt = new Set(exemptModules);
  const errors = [];
  const sources = Object.entries(files).map(([path, source]) => [normalize(path), source]);
  const others = [...sources, ...Object.entries(consumers).map(([path, source]) => [normalize(path), source])];
  for (const [path, source] of sources) {
    if (!/^src\/.+\.ts$/.test(path) || path.endsWith(".d.ts") || path.endsWith("/index.ts") || path.includes("/upstream/") || path === "src/product-identity.ts" || exempt.has(path)) continue;
    const stem = path.slice("src/".length, -".ts".length);
    const names = new Set([...source.matchAll(/^export\s+(?:declare\s+)?(?:async\s+)?(?:const|function|class|enum|let|abstract\s+class)\s+([A-Za-z_$][\w$]*)/gm)].map(match => match[1]));
    if (names.size === 0) continue;
    const importers = others.filter(([other, text]) => other !== path && refersTo(other, text, path, stem));
    for (const name of names) {
      const word = new RegExp(`\\b${name.replace(/\$/g, "\\$")}\\b`);
      if (!importers.some(([, text]) => word.test(text))) {
        errors.push(`${path}: export '${name}' has no production consumer; make it private or delete it`);
      }
    }
  }
  return errors;
}

/**
 * Names each repository script that nothing references. A reference is any `.mjs` path in another
 * file that resolves to the script from the repository root or from the referring file's directory.
 * Callers pass only current referrers; archived OpenSpec changes are history, not references.
 */
export function inspectScriptReferences(scripts, referrers) {
  const referenced = new Set();
  for (const [path, text] of Object.entries(referrers)) {
    const from = normalize(path);
    for (const match of text.matchAll(/[\w./-]*\.mjs\b/g)) {
      const token = match[0];
      for (const candidate of [normalize(posix.normalize(token)), normalize(posix.normalize(posix.join(dirname(from), token)))]) {
        if (candidate !== from) referenced.add(candidate);
      }
    }
  }
  return scripts.map(normalize).filter(script => !referenced.has(script)).sort()
    .map(script => `${script}: script has no reference; document how it runs or delete it`);
}

function refersTo(importer, text, target, stem) {
  if (!importer.startsWith("src/")) return text.includes(`${stem}.js`) || text.includes(`${stem}.ts`);
  for (const match of text.matchAll(/(?:from\s+|import\s*\(\s*|export\s+\*\s+from\s+)(["'])(\.\.?\/[^"']+)\1/g)) {
    if (resolveTypeScriptImport(importer, match[2]) === target) return true;
  }
  return false;
}

function resolveTypeScriptImport(importer, specifier) {
  const resolved = normalize(posix.normalize(posix.join(dirname(importer), specifier)));
  if (resolved.endsWith(".js")) return `${resolved.slice(0, -3)}.ts`;
  if (resolved.endsWith(".mjs")) return `${resolved.slice(0, -4)}.mts`;
  return resolved;
}

function normalize(path) {
  return path.replaceAll("\\", "/").replace(/^\.\//, "");
}
