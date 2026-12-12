# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- A1 pins Pi 1.10.0 at upstream commit 23b38e6, and its vendored copies, inventories, public API and feature baselines, and parity records match that release.
- The bundled catalog exposes GPT-6.3 Astra on OpenAI and OpenAI Codex with the pinned thinking-level mapping.
- Transcript notice preferences remain independent, and post-login provider defaults match Pi 1.10.0 without replacing explicit selections.
- New sessions retain exclusive writer reservations, and current editable tree entries navigate rather than incorrectly reporting a no-op.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/a1",
  "change": "pi-upgrade-1-10-0",
  "sourcePr": 1007,
  "archive": "openspec/changes/archive/2026-12-12-pi-upgrade-1-10-0/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-12-pi-upgrade-1-10-0/acceptance.md",
  "finalizedDate": "2026-12-12",
  "specBaseSha": "f6501d392dd43722572982e72dafdd4e6955d812",
  "acceptanceScenarios": [
    "A1 pins Pi 1.10.0 at upstream commit 23b38e6, and its vendored copies, inventories, public API and feature baselines, and parity records match that release.",
    "The bundled catalog exposes GPT-6.3 Astra on OpenAI and OpenAI Codex with the pinned thinking-level mapping.",
    "Transcript notice preferences remain independent, and post-login provider defaults match Pi 1.10.0 without replacing explicit selections.",
    "New sessions retain exclusive writer reservations, and current editable tree entries navigate rather than incorrectly reporting a no-op."
  ],
  "archiveDigest": "9c8c9c70de5b28977f34cf770d3a5b8f6f5837fb172a6dc777a8139a0a41ce96",
  "specDigest": "98af618803490552043ddf63fd5d97e9dc46343c32e1d71604fd32c77681cb2f",
  "tasksDigest": "8fd55d6723ae657bc032b4eafb5a399f12716b4a3a8190d9b5a2d9c13478c51c",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
