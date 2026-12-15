import type { ReleasePlan } from "./release-target.mjs";
import type { ReleaseChange } from "./release-notes.mjs";
export interface ReleaseRuntime {
  readonly cwd: string;
  git(args: readonly string[], directory?: string): string;
  gh(args: readonly string[]): string;
  releaseChanges(base: string, source: string): Promise<readonly ReleaseChange[]>;
  registry(name: string, version: string): Promise<unknown | null>;
  dispatchValidation(candidate: { repository: string; source: string; version: string }): Promise<{ runId: number; url: string; reused: boolean }>;
  waitForValidation(validation: { repository: string; source: string; runId: number; version: string; reused?: boolean }): Promise<unknown>;
  log(message: string): void;
  error(message: string): void;
  readonly signal?: AbortSignal;
  readonly releaseDate?: string;
}
export interface DraftReleaseNote {
  readonly id: number;
  readonly url: string;
  readonly version: string;
  readonly source: string;
  readonly markdown: string;
  readonly updatedAt: string;
}
export interface ReleaseResult extends ReleasePlan {
  readonly source: string;
  readonly draft: DraftReleaseNote;
  readonly validationRunId: number;
}
export function collectReleaseChanges(
  git: (args: readonly string[]) => string,
  gh: (args: readonly string[]) => string,
  base: string,
  source: string,
  options?: { readonly onRecovery?: (message: string) => void; readonly onWarning?: (message: string) => void },
): Promise<readonly ReleaseChange[]>;
export function createReleaseRuntime(options?: Partial<ReleaseRuntime>): ReleaseRuntime;
export function runRelease(args: readonly string[], runtime: ReleaseRuntime): Promise<ReleaseResult>;
