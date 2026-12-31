# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A scheduled Full regression or Publish run on develop is triaged only by the shared MyWorkflows nightly triage.
- A scheduled Full regression whose failed lanes never got a hosted runner is rerun whole, up to its third attempt.
- A scheduled Publish run is never rerun by the triage; its failure is reported on the nightly fix pull request.
- No a1-specific triage script, PR-attached Full regression selection or fix/nightly-regression branch rule remains.
- A startup budget key that overran in all of the last three runs of a nightly workflow is reported with its table.
- The startup judge reads the latest attempt of a recovered run and reports no verdict on evidence it cannot read.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/a1",
  "change": "adopt-shared-nightly-triage",
  "sourcePr": 1033,
  "archive": "openspec/changes/archive/2026-12-31-adopt-shared-nightly-triage/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-adopt-shared-nightly-triage/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "6c3bc0d114c89d1b007c23eb791ee980f34bdf82",
  "acceptanceScenarios": [
    "A scheduled Full regression or Publish run on develop is triaged only by the shared MyWorkflows nightly triage.",
    "A scheduled Full regression whose failed lanes never got a hosted runner is rerun whole, up to its third attempt.",
    "A scheduled Publish run is never rerun by the triage; its failure is reported on the nightly fix pull request.",
    "No a1-specific triage script, PR-attached Full regression selection or fix/nightly-regression branch rule remains.",
    "A startup budget key that overran in all of the last three runs of a nightly workflow is reported with its table.",
    "The startup judge reads the latest attempt of a recovered run and reports no verdict on evidence it cannot read."
  ],
  "archiveDigest": "5e4dc0c1ef934d3ec735e0b1422fb2a57dbfb5d54d5dd4637871db019368571b",
  "specDigest": "cb681c57ff12d466576c0ef8dedf7969985081e346d38ae408ada1e089531c47",
  "tasksDigest": "a6068e002d1f141ae83dd79de5508b3c4f990cb2e3937836bdf3949c7eca2cc5",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
