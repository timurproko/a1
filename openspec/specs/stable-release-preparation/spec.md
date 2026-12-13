# stable-release-preparation Specification

## Purpose

Defines verified changelog history recovery and develop-consistent stable candidate progress while preserving the explicit human action that authorizes publication.

## Requirements

### Requirement: Historical changelog commits retain unique merged pull request provenance

Stable preparation SHALL map every changelog-range first-parent commit to exactly one merged pull request into the same repository's develop branch. Exact merge-SHA associations SHALL remain preferred. Missing associations SHALL be recovered only through a unique squash-subject PR reference and independently verified commit equivalence, never by trusting the reference alone or omitting the commit.

#### Scenario: Exact merged association
- **WHEN** a changelog commit has one exact merged PR association
- **THEN** preparation uses that PR without invoking historical recovery

#### Scenario: Rewritten historical association
- **WHEN** the current commit lacks an exact association but references one merged PR whose recorded merge commit passes equivalence verification
- **THEN** preparation includes that PR once and identifies the verified historical recovery in concise output

#### Scenario: Ambiguous or unproven history
- **WHEN** a commit has ambiguous associations, no unique subject reference, an unmerged or foreign-base PR, unavailable evidence, or failed equivalence verification
- **THEN** preparation stops with a commit-specific reason before creating or refreshing a release draft

#### Scenario: Duplicate pull request
- **WHEN** two range commits resolve to the same PR
- **THEN** preparation rejects the duplicate instead of silently deduplicating the changelog

### Requirement: Historical equivalence permits only the known metadata cleanup

Historical recovery SHALL require equal trees, author and committer identities and timestamps, and ordered parents that are identical or already proven equivalent. Commit messages SHALL match after removing only recognized AI co-author trailer lines and their resulting blank-line cleanup. Missing or changed commit signatures SHALL not alone block this proof. Other message or content changes SHALL be refused.

#### Scenario: Attribution-only rewrite
- **WHEN** original and current commits differ only in recognized AI co-author lines, resulting blank lines, or signature metadata
- **THEN** matching tree, identity, timestamp, and parent evidence permits historical recovery

#### Scenario: Cascading rewritten parents
- **WHEN** a commit's ordered parents differ only by equivalence mappings already verified earlier in first-parent order
- **THEN** those mappings permit verification of the descendant without trusting an unverified parent

#### Scenario: Material mismatch
- **WHEN** tree, identity, timestamp, parent order, unverified parent identity, retained human attribution, or other message content differs
- **THEN** historical recovery is refused

### Requirement: Release candidate progress matches the develop presentation

Stable candidate observation SHALL use the same presentation as develop: version/run heading, full-log URL, status dots, concise job names, and available step counters. Existing develop output SHALL remain unchanged. Stable output SHALL identify validation rather than claim publication. Unchanged observations SHALL not repeat rows, and unsafe cursor updates SHALL fall back to readable plain output.

#### Scenario: Stable validation in progress
- **WHEN** a stable candidate is newly dispatched or an existing matching run is reused
- **THEN** release shows its version/run heading and full-log link with the same status, job, and step-counter presentation as develop, without raw GitHub watch screens

#### Scenario: Plain or resized terminal
- **WHEN** output is non-interactive, terminal geometry changes, or progress cannot safely fit the terminal
- **THEN** release retains readable status updates without unsafe cursor movement and respects the existing color opt-outs

#### Scenario: Development publication unchanged
- **WHEN** development publication is observed after sharing progress presentation
- **THEN** its existing headings, status rows, failure guidance, and npm verification behavior remain unchanged

### Requirement: Stable completion and interruption remain truthful

Successful candidate validation SHALL print the editable draft URL once and explain that native Publish release is still required. Failed validation SHALL show bounded producer diagnostics and the full-log link without claiming publication. Interrupted or unavailable observation SHALL report an unknown remote outcome and explain that the run can continue and the command can resume it.

#### Scenario: Successful validation
- **WHEN** the exact stable candidate run succeeds
- **THEN** the CLI points to its draft and asks the user to edit the changelog and choose Publish release, without publishing packages

#### Scenario: Failed validation
- **WHEN** candidate validation fails
- **THEN** the CLI reports the failing producers, labels the failure as validation, and says that the draft was not published

#### Scenario: Interrupted or unavailable observation
- **WHEN** observation is interrupted or cannot read GitHub status
- **THEN** the CLI does not cancel the remote run or report success and explains how to inspect and resume the existing run
