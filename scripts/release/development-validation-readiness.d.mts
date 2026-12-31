export interface DevelopmentValidationReadinessInput {
  eventName: string;
  draft?: boolean;
  linked?: string;
  finalized?: string;
}

export interface DevelopmentValidationReadinessDecision {
  validate: boolean;
  reason: "non-pull-request" | "draft" | "awaiting-finalization" | "finalization-state-unavailable" | "finalized-version-3" | "ready";
}

export function classifyDevelopmentValidationReadiness(input: DevelopmentValidationReadinessInput): DevelopmentValidationReadinessDecision;

export interface ReleaseReopeningValidationRoute {
  selected: boolean;
  reason: string;
}

export function classifyReleaseReopeningValidationRoute(input: {
  eventName: string;
  pull: any;
  reader: any;
}): Promise<ReleaseReopeningValidationRoute>;
export function classifyCurrentReleaseReopeningValidationRoute(input: {
  eventName: string;
  pull: any;
  reader: any;
  expectedNumber: number;
  expectedHead: string;
  expectedBase: string;
}): Promise<ReleaseReopeningValidationRoute>;
