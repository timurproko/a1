# Spec Delta

## MODIFIED Requirements

### Requirement: Historical changelog commits retain unique merged pull request provenance

Stable preparation SHALL prefer one verified merged pull request into the same repository's develop branch for each changelog-range first-parent commit. Exact merge-SHA associations SHALL remain preferred. Missing, unavailable, malformed, ambiguous, duplicate, or unproven PR attribution SHALL instead produce a commit-subject entry linked by its actual SHA, without blocking preparation or claiming verified PR provenance. Fallback warnings SHALL be summarized once by affected commit count.

#### Scenario: Exact merged association
- **WHEN** a changelog commit has one exact merged PR association
- **THEN** preparation uses that PR without invoking historical recovery

#### Scenario: Rewritten historical association
- **WHEN** the current commit lacks an exact association but references one merged PR whose recorded merge commit passes equivalence verification
- **THEN** preparation includes that PR once and identifies the verified historical recovery in concise output

#### Scenario: Ambiguous or unproven history
- **WHEN** a commit has ambiguous associations, no unique subject reference, an unmerged or foreign-base PR, unavailable evidence, or failed equivalence verification
- **THEN** preparation includes its subject and actual commit link without blocking draft creation or refresh and counts it in the single fallback warning instead of printing its identity and reason separately

#### Scenario: Duplicate pull request
- **WHEN** two range commits resolve to the same PR
- **THEN** preparation retains the first verified PR entry and represents the later commit with its own subject and commit link, counting the later commit in the fallback warning instead of dropping it or blocking preparation

#### Scenario: Unavailable or malformed association response
- **WHEN** the GitHub association request fails or returns malformed evidence
- **THEN** preparation uses locally available commit identity and subject for a counted fallback without requiring a second successful GitHub request

#### Scenario: Multiple fallback commits
- **WHEN** history collection completes with multiple fallback commits, whether for the same or different attribution failures
- **THEN** preparation emits exactly one warning containing the total affected commit count and explaining that commit links replace unverified PR attribution, without per-commit warning lines

#### Scenario: Single fallback commit
- **WHEN** history collection completes with exactly one fallback commit
- **THEN** preparation emits exactly one warning using singular commit wording and a count of one

#### Scenario: No fallback commits
- **WHEN** history collection completes with no fallback commits, including an empty range
- **THEN** preparation emits no attribution fallback warning

#### Scenario: Mixed verified and fallback history
- **WHEN** history collection includes exact PR associations, verified historical recoveries, and fallback commits
- **THEN** the warning counts only fallback commits while preserving the verified entries, historical recovery messages, and all commit-linked entries
