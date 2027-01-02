# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A scheduled Publish try that arrives before Full regression passes holds back; completion can then claim the night without another scheduled try.
- Both triggers use one claim and publish the exact commit returned by the shared gate, never the moving develop tip.
- The existing npm publishing identity and serialized queue remain in place, and both nightly Publish triggers reach the shared triage.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/a1",
  "change": "follow-passed-nightly-regression",
  "sourcePr": 1052,
  "archive": "openspec/changes/archive/2027-01-02-follow-passed-nightly-regression/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-follow-passed-nightly-regression/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "0c0995e1bb824c6d0b11672a09020b3344faa52a",
  "acceptanceScenarios": [
    "A scheduled Publish try that arrives before Full regression passes holds back; completion can then claim the night without another scheduled try.",
    "Both triggers use one claim and publish the exact commit returned by the shared gate, never the moving develop tip.",
    "The existing npm publishing identity and serialized queue remain in place, and both nightly Publish triggers reach the shared triage."
  ],
  "archiveDigest": "6ad5119d6bc188545ef7c2062a5598155f2ffd8612186fc4012fef0013e221ca",
  "specDigest": "6f914042fde344bb09412e10c5d837c30502184c6598076a8ae42caed7602f1c",
  "tasksDigest": "35ba9d16bc02f3497c90028299c3dd17607a22a9ceb89aab5ff45429f7f808c8",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
