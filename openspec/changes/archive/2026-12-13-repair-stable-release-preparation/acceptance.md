# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Historical changelog recovery preserves tree, attribution, identity and verified parent-chain checks rather than trusting PR numbers alone.
- Stable validation shares develop's concise progress presentation, while develop output and current-source publication authorization remain unchanged.
- Successful validation points to the editable draft; failures and interrupted observation do not claim publication or cancel the remote run.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/a1",
  "change": "repair-stable-release-preparation",
  "sourcePr": 1008,
  "archive": "openspec/changes/archive/2026-12-13-repair-stable-release-preparation/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-13-repair-stable-release-preparation/acceptance.md",
  "finalizedDate": "2026-12-13",
  "specBaseSha": "f21415f1bfd4fa9e6d3be2cd614c64cd8ec9a0cb",
  "acceptanceScenarios": [
    "Historical changelog recovery preserves tree, attribution, identity and verified parent-chain checks rather than trusting PR numbers alone.",
    "Stable validation shares develop's concise progress presentation, while develop output and current-source publication authorization remain unchanged.",
    "Successful validation points to the editable draft; failures and interrupted observation do not claim publication or cancel the remote run."
  ],
  "archiveDigest": "ba147e481a0f6538337c77d97c1336cc3a8ecdcea4edf1228dd39a1ae5f5e395",
  "specDigest": "cce5aa7847b6822444cd03118936914a4712c7a07001421ee38c2e3d75c234ac",
  "tasksDigest": "a1a326fad62921a70d4babe10d05d5c20c221af323659687b29d5ad0bfb21209",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
