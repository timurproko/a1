# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- The separate advisory caller forwards only the five audited producer workflows and retains the template event types, read permissions, and existing App credential names.
- Existing develop and master declarations, merge methods, release-tag App bypass, and successful release-reopening completion forwarding are preserved.
- The protection declaration adds review-label coverage without applying live policy, ruleset, or label changes; product-CI triggers remain untouched.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/a1",
  "change": "adopt-review-label-workflow",
  "sourcePr": 1003,
  "archive": "openspec/changes/archive/2026-12-04-adopt-review-label-workflow/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-04-adopt-review-label-workflow/acceptance.md",
  "finalizedDate": "2026-12-04",
  "specBaseSha": "266e5550f4e2866c9c2c7001a19dca9e720da946",
  "acceptanceScenarios": [
    "The separate advisory caller forwards only the five audited producer workflows and retains the template event types, read permissions, and existing App credential names.",
    "Existing develop and master declarations, merge methods, release-tag App bypass, and successful release-reopening completion forwarding are preserved.",
    "The protection declaration adds review-label coverage without applying live policy, ruleset, or label changes; product-CI triggers remain untouched."
  ],
  "archiveDigest": "285bc9bc020a2052638569824878aa52bb2cd709ccc799c1641063bfe95c26d2",
  "specDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "tasksDigest": "848629c33b4d3672ccae5880e80b5971f34ed93e89aa014fa33e9c0339cd4f2e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
