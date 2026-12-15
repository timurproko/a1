# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Confirmed no-step hosted-runner allocation failures trigger at most two same-run failed-job reruns with bounded backoff.
- Passing lanes and the candidate package are retained; actual test failures and unproven cancellations remain blocking.
- Restarted preparation resumes matching allocation-failed candidates without resetting the three-attempt ceiling.
- Interrupted or uncertain retries retain the run link and unknown-outcome guidance; human Publish release remains required.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/a1",
  "change": "retry-stable-runner-allocation",
  "sourcePr": 1017,
  "archive": "openspec/changes/archive/2026-12-15-retry-stable-runner-allocation/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-15-retry-stable-runner-allocation/acceptance.md",
  "finalizedDate": "2026-12-15",
  "specBaseSha": "ae8ca725204361cdc94e6c11c70ba2217e639602",
  "acceptanceScenarios": [
    "Confirmed no-step hosted-runner allocation failures trigger at most two same-run failed-job reruns with bounded backoff.",
    "Passing lanes and the candidate package are retained; actual test failures and unproven cancellations remain blocking.",
    "Restarted preparation resumes matching allocation-failed candidates without resetting the three-attempt ceiling.",
    "Interrupted or uncertain retries retain the run link and unknown-outcome guidance; human Publish release remains required."
  ],
  "archiveDigest": "4a5eaa8cc4858efdafc52ec9cdc10e08800b07d238bde59b446b27cc3ca6d22d",
  "specDigest": "f150f74f9773a5afd6ac62757e14c5c18f179f9b8089f33c9996bdb238c3bd01",
  "tasksDigest": "34ef1d82b0fe969ad98da77e1b6fbfaa1935a60584cd397290937f0f0ca46099",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
