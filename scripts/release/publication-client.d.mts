export type PublicationRunner = (executable: string, args: string[], options?: Record<string, unknown>) => string;

export function run(executable: string, args: string[], options?: Record<string, unknown>): string;
export function git(args: string[], options?: Record<string, unknown>): string;
export function gh(args: string[], options?: Record<string, unknown>): string;
export function repositoryName(): string;
export function authoritativeDevelopHead(): Promise<string>;
export function resolveDevelopPreview(source: string, options?: {
  manifestText?: string;
  repository?: string;
  pullsText?: string;
  /** The first-parent commit count of `source`; read from the local clone when omitted. */
  commitCount?: string;
}): Promise<{ source: string; pullRequest: number; version: string; packageName: string }>;
export function registryVersion(packageName: string, version: string, fetchImpl?: typeof fetch): Promise<Record<string, unknown> | null>;
export interface PublicationJob {
  id: number;
  name: string;
  status?: string;
  conclusion: string | null;
  /** Untrusted Actions metadata; only an explicit empty array proves no steps ran. */
  steps?: unknown;
}
export function describePublicationFailure(runId: number | string, options?: {
  run?: PublicationRunner;
  repository?: string;
  version?: string;
  jobs?: PublicationJob[];
  develop?: boolean;
  validation?: boolean;
}): string;
export interface PublicationOptions {
  run?: PublicationRunner;
  repository?: string;
  requestId?: string;
  write?: (text: string) => void;
  sleep?: (ms: number) => Promise<unknown>;
  signal?: AbortSignal;
  isTTY?: boolean;
  environment?: NodeJS.ProcessEnv;
  /** Read current output dimensions; defaults to stdout. Unknown dimensions disable cursor updates. */
  terminalSize?: () => { columns: number; rows: number };
}
export function dispatchPublication(channel: "develop", source: string, version: string, options?: PublicationOptions): Promise<number>;
export function publishDevelopmentPreview(preview: Awaited<ReturnType<typeof resolveDevelopPreview>>, installerPackageName: string, options?: PublicationOptions & {
  fetch?: typeof fetch;
  log?: (message: string) => void;
}): Promise<void>;
export function dispatchStableValidation(candidate: {
  repository: string;
  source: string;
  version: string;
}, options?: {
  run?: PublicationRunner;
  requestId?: string;
  sleep?: (ms: number) => Promise<unknown>;
}): Promise<{ runId: number; url: string; reused: boolean }>;
export interface StableValidationObservation {
  repository: string;
  source: string;
  runId: number;
  version: string;
  reused?: boolean;
}
export function waitForStableValidation(validation: StableValidationObservation, options?: PublicationOptions): Promise<Record<string, unknown>>;
export function localPackageIdentity(): Promise<{ name: string; version: string }>;
