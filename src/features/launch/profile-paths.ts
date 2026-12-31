import { homedir } from "node:os";
import { posix, win32 } from "node:path";

type PlatformPath = typeof posix;
import type { LaunchProfileId } from "./intent.js";
import { PRODUCT_IDENTITY } from "../../product-identity.js";
import { resolveProductPaths } from "../../foundation/lifecycle/paths.js";

export interface LaunchProfilePaths {
  readonly home: string;
  readonly managedStateRoot: string;
  readonly agentProfile: string;
}

export interface LaunchProfilePathOptions {
  readonly environment?: NodeJS.ProcessEnv;
  readonly home?: string;
  readonly readHome?: () => string;
  readonly platform?: NodeJS.Platform;
}

export function resolveLaunchProfilePaths(options: LaunchProfilePathOptions = {}): LaunchProfilePaths {
  const environment = options.environment ?? process.env;
  const path = options.platform === "win32" || (options.platform === undefined && process.platform === "win32") ? win32 : posix;
  const selectedHome = options.home ?? environment[PRODUCT_IDENTITY.environment.profileHome] ?? options.readHome?.() ?? homedir();
  const home = validateAbsolutePath(selectedHome, "effective user home", path);
  const agentProfile = path.resolve(home, PRODUCT_IDENTITY.state.piAgentProfile);
  return Object.freeze({
    home,
    managedStateRoot: path.dirname(agentProfile),
    agentProfile,
  });
}

/** Select history storage without relocating control state or probing former stores. */
export function resolvePromptHistoryDataDir(options: LaunchProfilePathOptions = {}): string {
  const environment = options.environment ?? process.env;
  const platform = options.platform ?? process.platform;
  const developmentHistoryDataDir = environment[PRODUCT_IDENTITY.environment.developmentHistoryDataDir];
  if (developmentHistoryDataDir !== undefined) {
    return resolveProductPaths({ ...environment, [PRODUCT_IDENTITY.environment.dataDir]: developmentHistoryDataDir }, platform).dataDir;
  }
  if (environment[PRODUCT_IDENTITY.environment.dataDir] !== undefined) {
    return resolveProductPaths(environment, platform).dataDir;
  }
  const path = platform === "win32" ? win32 : posix;
  return path.join(resolveLaunchProfilePaths(options).managedStateRoot, "data");
}

export function configurationRootForProfile(
  profileId: LaunchProfileId,
  paths: LaunchProfilePaths,
): string | null {
  return profileId === "a1" ? paths.agentProfile : null;
}

function validateAbsolutePath(value: string, name: string, path: PlatformPath): string {
  if (value.length === 0 || value.includes("\0")) throw new TypeError(`${name} is invalid`);
  if (!path.isAbsolute(value)) throw new TypeError(`${name} must be absolute`);
  return path.resolve(value);
}
