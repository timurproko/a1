# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A1 pins Pi 1.12.0 at upstream commit 145f6b3, and its vendored copies, inventories, public API and feature baselines, and parity records match that release.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/a1",
  "change": "pi-upgrade-1-12-0",
  "sourcePr": 1022,
  "archive": "openspec/changes/archive/2026-12-31-pi-upgrade-1-12-0/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-pi-upgrade-1-12-0/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "21ee04d4c7b5ee6a043708e10f01473f9b393040",
  "acceptanceScenarios": [
    "A1 pins Pi 1.12.0 at upstream commit 145f6b3, and its vendored copies, inventories, public API and feature baselines, and parity records match that release."
  ],
  "archiveDigest": "ea756a5242355911d51a6b43ef4aa241d979f318afd428e71e64c7910a2a6780",
  "specDigest": "4a29844174f0712473b029cbfb16e2a9f7f00ee748f05b301147e10d7af01a0b",
  "tasksDigest": "4ed29129f7dd531be935eeeedc73506a7011e8a92440e1d0aafef142f784028b",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
