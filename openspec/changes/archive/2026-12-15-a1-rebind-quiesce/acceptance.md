# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Rebinding cannot start checkout-bound footer or automatic naming probes in the checkout being left; the existing PR lookup and REST fallback are unchanged.
- Repository cleanup starts only after checkout-bound metadata processes finish, including an admitted GitHub CLI shim waiting for its child.
- Consecutive completion attempts against the same live probe retain the claim, identify the probe and its known PID, and explicitly report that cleanup did not run.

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
    "Rebinding cannot start checkout-bound footer or automatic naming probes in the checkout being left; the existing PR lookup and REST fallback are unchanged.",
    "Repository cleanup starts only after checkout-bound metadata processes finish, including an admitted GitHub CLI shim waiting for its child.",
    "Consecutive completion attempts against the same live probe retain the claim, identify the probe and its known PID, and explicitly report that cleanup did not run."
  ],
  "archiveDigest": "39d830802c6baf49e0439359a9eafc1df6809ffa360c6178d5f45db7303fdf40",
  "specDigest": "be01ce2bdcb8c26ebf26ffac1b7eaf457d4ebcbc2ab6f5a02660ec76cfdfd304",
  "tasksDigest": "8a8344b6461b1bea8648baf5e2f0e9d61fd37f864343dee24575cb132ee0ca3d",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
