# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Positive fallback counts produce exactly one warning with singular or plural commit wording; zero produces no warning.
- Exact and recovered PRs are excluded from the count, and every fallback retains its subject and actual commit link.
- Local history failures remain blocking, and source, registry, candidate-validation, and human publication gates are unchanged.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/a1",
  "change": "summarize-release-history-warnings",
  "sourcePr": 1014,
  "archive": "openspec/changes/archive/2026-12-14-summarize-release-history-warnings/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-14-summarize-release-history-warnings/acceptance.md",
  "finalizedDate": "2026-12-14",
  "specBaseSha": "01a9832a5a5da6559aa0036ab17deed151effea4",
  "acceptanceScenarios": [
    "Positive fallback counts produce exactly one warning with singular or plural commit wording; zero produces no warning.",
    "Exact and recovered PRs are excluded from the count, and every fallback retains its subject and actual commit link.",
    "Local history failures remain blocking, and source, registry, candidate-validation, and human publication gates are unchanged."
  ],
  "archiveDigest": "5966dd9dbb5317b96d858ad20e8ac2046d036fb1611c85c31ea9cff739ff4a41",
  "specDigest": "b8cd817d020d31805a4d002859e5bd3121b25de45e944551b10f3d0f5ae7b5a0",
  "tasksDigest": "42bb550d44161e33af984abf7891c7236f10fa1514578f93b79a9457dbbef1b8",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
