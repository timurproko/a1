import type { UpgradeChangeInput } from "./pi-upgrade-report.mjs";

export function writeUpgradeScaffold(input: Omit<UpgradeChangeInput, "maintenanceSpec"> & { readonly repository: string }): Promise<boolean>;
