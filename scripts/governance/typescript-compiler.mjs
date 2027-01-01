/**
 * The TypeScript names the governance checks read sources and modules with. TypeScript 7 serves its
 * compiler API through a client that runs the compiler as a child process, so one shared client and
 * one module own that translation; the checks import names from here, never from "typescript" itself.
 */
import { API, ModuleKind, ModuleResolutionKind, ScriptKind, ScriptTarget, SymbolFlags, flattenDiagnosticMessage } from "typescript/sync";
import { isNoSubstitutionTemplateLiteral, isStringLiteral } from "typescript/ast";
import { resolve } from "node:path";
import { serverFS } from "typescript/fs";

export * from "typescript/ast";
export { API, ModuleKind, ModuleResolutionKind, ScriptKind, ScriptTarget, SymbolFlags, flattenDiagnosticMessage, serverFS };

let sharedClient;

/**
 * Rationale: parsing many files through one client avoids starting a compiler process per file. The client is
 * not closed on exit: closing it from an exit handler reads from a child that is already gone.
 */
function sharedApi() {
  sharedClient ??= new API({ cwd: process.cwd() });
  return sharedClient;
}

/** Parse one source text into a syntax tree whose nodes are read through the shared client. */
export function createSourceFile(fileName, text, scriptKind = ScriptKind.TS) {
  return sharedApi().createSourceFile(fileName, text, { scriptKind }).sourceFile;
}

/**
 * Syntax errors of one source text, read from a one-file program whose contents are an in-memory layer
 * over the disk, so the text checked is the text given even when the file itself differs on disk.
 * Rationale: TypeScript 7 exposes parse diagnostics through a program, not on the syntax tree. The root file
 * takes the extension of the script kind: the program only parses files its extension makes a source.
 */
export function syntacticDiagnostics(fileName, text, scriptKind = ScriptKind.TS) {
  const extension = EXTENSION_BY_KIND.get(scriptKind) ?? ".ts";
  const rooted = resolve(process.cwd(), fileName.replace(/\.[^./\\]*$/u, "") + extension).replace(/\\/gu, "/");
  const snapshot = sharedApi().createSnapshot({
    fileSystem: { kind: "layer", files: { [rooted]: text } },
    createPrograms: [{ rootFiles: [rooted], compilerOptions: PARSE_OPTIONS }],
  });
  try {
    const [project] = snapshot.getProjects();
    return snapshot.getProgram(project.id).getSyntacticDiagnostics(rooted);
  } finally {
    snapshot.dispose();
  }
}

const EXTENSION_BY_KIND = new Map([[ScriptKind.TS, ".ts"], [ScriptKind.TSX, ".tsx"], [ScriptKind.JS, ".js"], [ScriptKind.JSX, ".jsx"]]);

const PARSE_OPTIONS = Object.freeze({
  allowJs: true,
  noLib: true,
  noResolve: true,
  types: [],
  module: ModuleKind.NodeNext,
  moduleResolution: ModuleResolutionKind.NodeNext,
  target: ScriptTarget.ESNext,
});

/**
 * Compatibility: TypeScript 7 no longer exports isStringLiteralLike; a string literal or an untemplated
 * template literal is the same node set the older helper named.
 */
export function isStringLiteralLike(node) {
  return isStringLiteral(node) || isNoSubstitutionTemplateLiteral(node);
}

/** Open a compiler client for one run with its own host file system; the caller closes it. */
export function openCompilerApi(options) {
  return new API(options);
}
