# stable-release-preparation Specification

## Purpose

Defines verified changelog history recovery and develop-consistent stable candidate progress while preserving the explicit human action that authorizes publication.

## Requirements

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

### Requirement: Historical equivalence permits only the known metadata cleanup

Historical PR enrichment SHALL require equal trees, author and committer identities and timestamps, and ordered parents that are identical or already proven equivalent. Messages SHALL match after removing only recognized AI co-author lines and resulting blank-line cleanup. Missing or changed signatures SHALL not alone block proof. Other differences SHALL refuse PR enrichment, not release preparation; the commit fallback SHALL remain available.

#### Scenario: Attribution-only rewrite
- **WHEN** original and current commits differ only in recognized AI co-author lines, resulting blank lines, or signature metadata
- **THEN** matching tree, identity, timestamp, and parent evidence permits historical recovery

#### Scenario: Cascading rewritten parents
- **WHEN** a commit's ordered parents differ only by equivalence mappings already verified earlier in first-parent order
- **THEN** those mappings permit verification of the descendant without trusting an unverified parent

#### Scenario: Material mismatch
- **WHEN** tree, identity, timestamp, parent order, unverified parent identity, retained human attribution, or other message content differs
- **THEN** historical PR enrichment is refused and preparation uses a warned commit fallback without treating the mismatch as publication authority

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

### Requirement: Unresolved changelog entries remain visible and safe

Every unresolved changelog commit SHALL remain visible in generated notes, including maintenance commits normally filtered from verified PR entries. Fallback entries SHALL use escaped, bounded single-line subject text and a repository commit link identified by SHA, not a claimed PR link. Existing verified PR categorization and filtering SHALL remain unchanged.

#### Scenario: Unresolved maintenance commit
- **WHEN** unresolved history has a maintenance or generated-repair subject normally omitted from verified PR notes
- **THEN** its commit fallback remains in the editable draft rather than being silently filtered out

#### Scenario: Untrusted or oversized subject
- **WHEN** a fallback subject contains Markdown metacharacters, a PR-number hint, control characters, or excessive text
- **THEN** preparation renders safe bounded single-line text with the actual SHA link and does not infer a verified PR from the subject

### Requirement: Changelog fallback grants no publication authority

Historical attribution warnings SHALL NOT bypass authoritative source or baseline selection, version/tag/registry checks, successful exact-source candidate validation, validated-artifact publication, or authorized native human Publish release. Required release-state reads SHALL remain mandatory even when optional changelog attribution is unavailable.

#### Scenario: Missing attribution with valid release source
- **WHEN** historical PR evidence is unavailable but the source and release state pass their ordinary checks
- **THEN** preparation creates or refreshes the draft with fallback notes and waits for exact-source candidate validation before printing its edit link

#### Scenario: Independent publication blocker
- **WHEN** source identity is stale, a version or tag conflicts, mandatory release state is unavailable, or candidate validation fails
- **THEN** the ordinary release blocker remains enforced regardless of any historical attribution fallback

### Requirement: Optional historical evidence reads are compact bounded and quiet

Stable preparation SHALL limit optional historical evidence reads by time and captured output size and SHALL NOT forward their raw subprocess diagnostics to the terminal. Historical commit reads SHALL retain every field needed for equivalence verification without returning unrelated file patches. Failed reads SHALL use the existing counted commit fallback, never weaken provenance proof or mandatory release checks.

#### Scenario: Large historical patch response
- **WHEN** a historical commit has file patches exceeding the ordinary subprocess output limit but its required verification metadata fits within the bounded reader
- **THEN** preparation can verify its metadata without transporting the patches through the subprocess output buffer or treating patch size alone as missing provenance

#### Scenario: Optional query fails or exceeds its bounds
- **WHEN** a historical commit or PR query fails, times out, or exceeds its bounded output size
- **THEN** preparation emits no raw pipe or subprocess error text and retains the affected commit through the ordinary single fallback-count warning and SHA-linked entry

#### Scenario: Projected evidence is malformed or incomplete
- **WHEN** compact historical metadata is missing or changes a required tree, identity, timestamp, ordered parent, message, or PR identity field
- **THEN** preparation refuses unproven PR attribution and uses its counted commit fallback instead of accepting weaker evidence

#### Scenario: Required release check fails
- **WHEN** mandatory repository identity, local history, source, release-state, tag, registry, or exact-source validation fails
- **THEN** preparation remains blocked with its existing required failure behavior regardless of the quiet optional evidence reader

#### Scenario: Valid evidence and compact output
- **WHEN** exact PR associations and historical recovery evidence pass all existing checks
- **THEN** preparation preserves their PR entries and verified recovery notices and does not add them to the fallback count
