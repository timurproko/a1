# Tasks

## 1. Reviewable Pi upgrade scaffolds use the maintained identity contract

- [ ] 1.1 Wire the proposer, scaffold renderer and declaration to pi-upgrade-maintenance and its pinned-identity requirement; renderer tests demonstrate candidate version and commit replacement with complete scenario preservation and no neighboring requirement leakage.
- [ ] 1.2 Cover the real maintained spec and filesystem scaffold boundary in focused tests, including absent retired presentation spec, complete new planning artifacts, untouched existing reviewer files, and clear malformed-input errors.
- [ ] 1.3 Retain failed and blocked gate evidence and unchecked outcomes in the generated draft and report; focused report tests demonstrate compilation and conflict findings survive scaffold generation.
- [ ] 1.4 Update docs/architecture/toolchain.md to identify the maintained scaffold input and unchanged reporting behavior; run only the Pi upgrade report/scaffold tests and pinned strict change validation, recording their results.

## Workflow follow-up

- After this repair is finalized and merged, generate or continue the separate Pi 1.10.0 upgrade draft and resolve its compatibility work under its own plan.
- Keep PR 1005 separate; do not close it merely because the Pi proposal failure is repaired.
