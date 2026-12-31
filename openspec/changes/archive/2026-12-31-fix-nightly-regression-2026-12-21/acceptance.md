# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Selection copy finds the boundary of a printable ASCII row without grapheme segmentation, so a 16 MiB row is extracted in under a second on Node 22 as well as Node 24.
- Rows with any character outside printable ASCII keep the grapheme-segmented boundary walk and its cell widths.
- The native heartbeat-lock test starts its PowerShell lock helper before the recovery worker, so the helper's cold start no longer counts against the fake npm's release wait.
- Copy test limits, the fake npm wait, the lock hold, recovery timeouts, assertions and platform lanes stay as they were.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/a1",
  "change": "fix-nightly-regression-2026-12-21",
  "sourcePr": 1019,
  "archive": "openspec/changes/archive/2026-12-31-fix-nightly-regression-2026-12-21/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-fix-nightly-regression-2026-12-21/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "23381ee7836650c4a3265db2d06cde9797afaf31",
  "acceptanceScenarios": [
    "Selection copy finds the boundary of a printable ASCII row without grapheme segmentation, so a 16 MiB row is extracted in under a second on Node 22 as well as Node 24.",
    "Rows with any character outside printable ASCII keep the grapheme-segmented boundary walk and its cell widths.",
    "The native heartbeat-lock test starts its PowerShell lock helper before the recovery worker, so the helper's cold start no longer counts against the fake npm's release wait.",
    "Copy test limits, the fake npm wait, the lock hold, recovery timeouts, assertions and platform lanes stay as they were."
  ],
  "archiveDigest": "8f4706dc35f0288f75cb8c353a543b84c273816413d7808c33deae38a4e9e02b",
  "specDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "tasksDigest": "dacb79ced8b85e6c12ef4b817ebfed7ec3341c9366b58a915451322ae24039fd",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
