# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Historical commit reads omit patch and signature payloads before Node buffers their output while retaining all equivalence evidence.
- Optional history queries capture both output streams with a thirty-second timeout and sixteen-MiB cap, using the existing fallback summary on failure.
- Malformed verification fields and parent objects still refuse attribution rather than being normalized into accepted evidence.
- Required repository, history, source, release-state, registry, candidate-validation, and human publication checks remain unchanged.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/a1",
  "change": "bound-release-history-evidence",
  "sourcePr": 1015,
  "archive": "openspec/changes/archive/2026-12-15-bound-release-history-evidence/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-15-bound-release-history-evidence/acceptance.md",
  "finalizedDate": "2026-12-15",
  "specBaseSha": "0430d85daf82ad1ac26b30d11af3e20348e19673",
  "acceptanceScenarios": [
    "Historical commit reads omit patch and signature payloads before Node buffers their output while retaining all equivalence evidence.",
    "Optional history queries capture both output streams with a thirty-second timeout and sixteen-MiB cap, using the existing fallback summary on failure.",
    "Malformed verification fields and parent objects still refuse attribution rather than being normalized into accepted evidence.",
    "Required repository, history, source, release-state, registry, candidate-validation, and human publication checks remain unchanged."
  ],
  "archiveDigest": "8446905aa1051e3419db98468df01f0c35f176fdc9876477499122c419dbb468",
  "specDigest": "c9313f4100ff2d60a5e307b3b30eaebe7551c86046b41c6fecce7617d66984d5",
  "tasksDigest": "faa7f961c4fbaa3366dd9cac7fef7719d8039fe740375eac4a87dd3cf3e31985",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
