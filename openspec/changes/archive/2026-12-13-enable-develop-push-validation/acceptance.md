# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Develop-only unfiltered pushes validate the immutable event head across the complete before-to-head span using the existing bounded non-PR selection and explicit exemptions.
- PR and push runs emit the required aggregate; dispatch retains diagnostic identity and cannot displace push validation through concurrency.
- Selected-head and owner-outcome checks still reject stale, missing, failed, cancelled, or unexpectedly skipped evidence while exhaustive owners remain deferred.
- Focused contracts preserve PR readiness and trusted-base Full regression without changing release authorization, permissions, timeouts, budgets, or owner cadences.
- The reviewed trigger inventory and operational docs describe post-merge health evidence without claiming hosted execution before merge.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/a1",
  "change": "enable-develop-push-validation",
  "sourcePr": 1010,
  "archive": "openspec/changes/archive/2026-12-13-enable-develop-push-validation/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-13-enable-develop-push-validation/acceptance.md",
  "finalizedDate": "2026-12-13",
  "specBaseSha": "901b398d1254566ef089f834c03c8120869d1182",
  "acceptanceScenarios": [
    "Develop-only unfiltered pushes validate the immutable event head across the complete before-to-head span using the existing bounded non-PR selection and explicit exemptions.",
    "PR and push runs emit the required aggregate; dispatch retains diagnostic identity and cannot displace push validation through concurrency.",
    "Selected-head and owner-outcome checks still reject stale, missing, failed, cancelled, or unexpectedly skipped evidence while exhaustive owners remain deferred.",
    "Focused contracts preserve PR readiness and trusted-base Full regression without changing release authorization, permissions, timeouts, budgets, or owner cadences.",
    "The reviewed trigger inventory and operational docs describe post-merge health evidence without claiming hosted execution before merge."
  ],
  "archiveDigest": "b83b052ea1f1e8bc3865532a27b952a7ca83b79a097eceed75ce074213ccafd4",
  "specDigest": "334b3b518563976a696244e495bb14d3534e748ab3fcf99596d1cbce0d8fca00",
  "tasksDigest": "3418fae31de3e28cebbd6fbc713cbb0a4693d92a62301b1aa219040e46f54481",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
