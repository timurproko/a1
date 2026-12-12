# Tasks

## 1. Reviewable Pi upgrade scaffolds use the maintained identity contract

- [x] 1.1 Wire the proposer, scaffold renderer and declaration to pi-upgrade-maintenance and its pinned-identity requirement; renderer tests demonstrate candidate version and commit replacement with complete scenario preservation and no neighboring requirement leakage.
- [x] 1.2 Cover the real maintained spec and filesystem scaffold boundary in focused tests, including absent retired presentation spec, complete new planning artifacts, untouched existing reviewer files, and clear malformed-input errors.
- [x] 1.3 Retain failed and blocked gate evidence and unchecked outcomes in the generated draft and report; focused report tests demonstrate compilation and conflict findings survive scaffold generation.
- [x] 1.4 Update docs/architecture/toolchain.md to identify the maintained scaffold input and unchanged reporting behavior; run only the Pi upgrade report/scaffold tests and pinned strict change validation, recording their results.

Verification: the two focused Vitest files pass all 16 tests; scoped strict TypeScript checking passes for those files and imported declarations; Node syntax checks pass for the proposer, report renderer and scaffold writer; pinned strict validation accepts this change. No full local suite or network candidate evaluation was run.

## Workflow follow-up

- After this repair is finalized and merged, generate or continue the separate Pi 1.10.0 upgrade draft and resolve its compatibility work under its own plan.
- Keep PR 1005 separate; do not close it merely because the Pi proposal failure is repaired.
