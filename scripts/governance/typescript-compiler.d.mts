import type { Node, SourceFile } from "typescript/ast";
import type { API, Diagnostic, ScriptKind } from "typescript/sync";
import type { FileSystemCallbacks } from "typescript/fs";

export * from "typescript/ast";
export { API, ModuleKind, ModuleResolutionKind, ScriptKind, ScriptTarget, SymbolFlags, flattenDiagnosticMessage, serverFS } from "typescript/sync";

export function createSourceFile(fileName: string, text: string, scriptKind?: ScriptKind): SourceFile;
export function isStringLiteralLike(node: Node): boolean;
export function syntacticDiagnostics(fileName: string, text: string, scriptKind?: ScriptKind): readonly Diagnostic[];
export function openCompilerApi(options: { cwd?: string; fs?: FileSystemCallbacks }): API;
