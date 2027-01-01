# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The 2027-01-01 nightly failure of `Nightly development publication` on the default branch is repaired: its failed jobs pass on the fix head, without weakened assertions, budgets, timeouts or coverage.
- The Pi compatibility lifecycle test waits for the owned UI frame that shows each expected text, so pi-tui 1.12's cost-spaced frames no longer fail it on a slow runner.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/a1",
  "change": "fix-nightly-publication-2027-01-01",
  "sourcePr": 1051,
  "archive": "openspec/changes/archive/2027-01-01-fix-nightly-publication-2027-01-01/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-fix-nightly-publication-2027-01-01/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "6effb060cbe8737861525d8b6be6aea19ac9c20a",
  "acceptanceScenarios": [
    "The 2027-01-01 nightly failure of `Nightly development publication` on the default branch is repaired: its failed jobs pass on the fix head, without weakened assertions, budgets, timeouts or coverage.",
    "The Pi compatibility lifecycle test waits for the owned UI frame that shows each expected text, so pi-tui 1.12's cost-spaced frames no longer fail it on a slow runner."
  ],
  "archiveDigest": "03a2e596cf064d8be11c8cc28ffd5c4cc7a26c199c14656a4a028f8a3a5ebeff",
  "specDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "tasksDigest": "c7c6d395e17b24ba6fef5b32ae1376d2f5538ec073db85d6fbb5ea00412be2f7",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
