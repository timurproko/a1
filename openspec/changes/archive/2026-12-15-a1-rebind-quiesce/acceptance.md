# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Exact PR discovery uses the verified primary checkout and configured base and head, including forks, and retains confirmed metadata on transient failure.
- Rebinding cannot start a footer or automatic naming probe in the checkout being left; declared cleanup runs only after checkout-bound probes have exited.
- Two completion attempts against the same live probe retain the claim, identify the probe and its known PID, and explicitly report that cleanup did not run.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/a1",
  "change": "a1-rebind-quiesce",
  "sourcePr": 1016,
  "archive": "openspec/changes/archive/2026-12-15-a1-rebind-quiesce/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-15-a1-rebind-quiesce/acceptance.md",
  "finalizedDate": "2026-12-15",
  "specBaseSha": "ae8ca725204361cdc94e6c11c70ba2217e639602",
  "acceptanceScenarios": [
    "Exact PR discovery uses the verified primary checkout and configured base and head, including forks, and retains confirmed metadata on transient failure.",
    "Rebinding cannot start a footer or automatic naming probe in the checkout being left; declared cleanup runs only after checkout-bound probes have exited.",
    "Two completion attempts against the same live probe retain the claim, identify the probe and its known PID, and explicitly report that cleanup did not run."
  ],
  "archiveDigest": "cf4268dccd80b9711eb539c753c2f10257a59bf1996dc41fe2b303e34edb27ed",
  "specDigest": "6d059516513cfee2ab13ed606ee92e56c2abeaa4d38833c3284c9716469c98ea",
  "tasksDigest": "e62d6adf920d637227180b35a55faa5e6e22b0e3c983ff251b357e305f875aac",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
