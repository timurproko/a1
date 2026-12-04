# Tasks

## 1. Isolated shared advisory caller and workflow governance

- [x] 1.1 Add `.github/workflows/review-labels.yml` from the MyWorkflows template with exactly the five audited producers; add focused YAML contracts for template events/action types, five read permissions, main reusable identity, credentials, and absence of local steps/self/wildcard subscriptions.
- [x] 1.2 Extend only the workflow inventory and inspector for the shared review-label caller and its review/check/status events; extend `github-repository-governance.test.ts` to cover the inventory, exact moving-main exception, and rejection of other refs or executable local steps, then run that targeted test file.
- [x] 1.3 Add the advisory caller explanation to `docs/ci-release-runbook.md`; verify its event isolation against delivery/product-CI triggers in the focused caller contracts without changing those existing workflows.

## 2. Expanded protection declaration with release behavior preserved

- [ ] 2.1 Extend `.github/protection.json` to the audited proposed semantics, preserving all three branch/tag entries and existing workflow paths; add focused contracts for the exact expanded paths/events, gate, merge methods, master declaration, and release App bypass, then run those contracts.
- [ ] 2.2 Add regression coverage for delivery's successful release-reopening completion forwarding and unchanged reopening safeguards; run the focused caller contracts and `test/repository-governance/release-reopening-auto-merge.test.ts`.
- [ ] 2.3 Update only the runbook's applicable declaration explanation to distinguish desired policy from live settings and list the separately authorized follow-ups in the handoff; inspect the final diff to confirm no CI/delivery/reopening workflow or settings edits, and run pinned OpenSpec validation plus delivery body preflight.
