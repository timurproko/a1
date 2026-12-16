# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Release-state updates flush durable state before atomic replacement without flushing the ephemeral process lock.
- Competing dead-owner recovery retains all eight writers and checks every committed revision before fixture cleanup.
- The five-second acquisition deadline, ownership safeguards, assertions, budgets, timeouts, and platform coverage remain enforced.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/a1",
  "change": "fix-nightly-regression-2026-12-15",
  "sourcePr": 1018,
  "archive": "openspec/changes/archive/2026-12-15-fix-nightly-regression-2026-12-15/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-15-fix-nightly-regression-2026-12-15/acceptance.md",
  "finalizedDate": "2026-12-15",
  "specBaseSha": "5a1e6b5f120b9e36c2eac2c8bb7a97a35fad9a60",
  "acceptanceScenarios": [
    "Release-state updates flush durable state before atomic replacement without flushing the ephemeral process lock.",
    "Competing dead-owner recovery retains all eight writers and checks every committed revision before fixture cleanup.",
    "The five-second acquisition deadline, ownership safeguards, assertions, budgets, timeouts, and platform coverage remain enforced."
  ],
  "archiveDigest": "8709c0af4bced5b4ea2a11b7f9906d9c4fd907f1edbc38b28df905d126abf2c6",
  "specDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "tasksDigest": "dacb79ced8b85e6c12ef4b817ebfed7ec3341c9366b58a915451322ae24039fd",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
