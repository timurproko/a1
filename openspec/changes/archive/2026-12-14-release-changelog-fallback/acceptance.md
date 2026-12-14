# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Missing or unproven historical pull-request evidence yields a warned commit-linked entry instead of blocking stable draft preparation.
- Unresolved maintenance commits stay visible, and fallback subjects are safely escaped and bounded without inventing pull-request provenance.
- New drafts and stale-draft refreshes retain commit notes and reach exact-source validation when optional historical GitHub requests fail.
- Required release-state reads, source freshness, version consistency, tag and registry checks, and failed candidate validation still block publication.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/a1",
  "change": "release-changelog-fallback",
  "sourcePr": 1012,
  "archive": "openspec/changes/archive/2026-12-14-release-changelog-fallback/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-14-release-changelog-fallback/acceptance.md",
  "finalizedDate": "2026-12-14",
  "specBaseSha": "bc4e7ff5d0ebc553f8e4792af380a25474dd7388",
  "acceptanceScenarios": [
    "Missing or unproven historical pull-request evidence yields a warned commit-linked entry instead of blocking stable draft preparation.",
    "Unresolved maintenance commits stay visible, and fallback subjects are safely escaped and bounded without inventing pull-request provenance.",
    "New drafts and stale-draft refreshes retain commit notes and reach exact-source validation when optional historical GitHub requests fail.",
    "Required release-state reads, source freshness, version consistency, tag and registry checks, and failed candidate validation still block publication."
  ],
  "archiveDigest": "786ea9de788135ed55d735116482f2aa65d6532022800295aa77c98dbb5982f9",
  "specDigest": "520f5d1e6cdf96f51c8af52953e18ffa9a79993d114ee27aa83c8eea24bb2fbe",
  "tasksDigest": "6d40e7127ea3e912006bc1e184cd7c9b0801ffd521728657d4870bbade038ffe",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
