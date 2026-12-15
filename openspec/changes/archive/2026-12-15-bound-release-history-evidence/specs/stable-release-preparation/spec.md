# Spec Delta

## ADDED Requirements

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
