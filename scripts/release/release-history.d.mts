export interface HistoricalPullRequest {
  readonly number: number;
  readonly title: string;
  readonly html_url: string;
  readonly merge_commit_sha: string;
}
export function createReleaseHistoryResolver(
  gh: (args: readonly string[]) => string,
  repository: string,
  onRecovery?: (message: string) => void,
): (commit: string) => HistoricalPullRequest;
