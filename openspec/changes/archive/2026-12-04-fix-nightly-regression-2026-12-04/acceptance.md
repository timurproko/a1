# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Durable incident fixtures survive OpenSpec history deletion while missing, corrupt and duplicate evidence still fail closed.
- Shell history and image-limit contracts require the labelled counter and the real Settings path, not the obsolete command hint.
- Pi consumer metadata matches the source tree without changing pinned exports, declaration hashes, versions or validation limits.
- Product identity approvals remain exact after the intentional specification reset.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/a1",
  "change": "fix-nightly-regression-2026-12-04",
  "sourcePr": 1004,
  "archive": "openspec/changes/archive/2026-12-04-fix-nightly-regression-2026-12-04/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-04-fix-nightly-regression-2026-12-04/acceptance.md",
  "finalizedDate": "2026-12-04",
  "specBaseSha": "5994fc603128c57344f501fff71016a5f01231a4",
  "acceptanceScenarios": [
    "Durable incident fixtures survive OpenSpec history deletion while missing, corrupt and duplicate evidence still fail closed.",
    "Shell history and image-limit contracts require the labelled counter and the real Settings path, not the obsolete command hint.",
    "Pi consumer metadata matches the source tree without changing pinned exports, declaration hashes, versions or validation limits.",
    "Product identity approvals remain exact after the intentional specification reset."
  ],
  "archiveDigest": "8441c40760506074eb70f1a4819d4f34016ee396fbc34f4ab39fceb1afb19200",
  "specDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "tasksDigest": "dacb79ced8b85e6c12ef4b817ebfed7ec3341c9366b58a915451322ae24039fd",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
