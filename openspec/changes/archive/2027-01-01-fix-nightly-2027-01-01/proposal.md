## Why

Nightly `Full regression` on the default branch at `c552aa8` (https://github.com/timurproko/a1/actions/runs/53113478352): `Full regression / Complete non-physical regression (ubuntu-24.04, node 24)`, `Full regression / Complete non-physical regression (macos-15, node 24)`, `Full regression / Complete non-physical regression (windows-2025, node 24, core)`, `Full regression / Complete non-physical regression (windows-2025, node 22, core)`, `Full regression / Complete non-physical regression (windows-2025, node 22)`, `Full regression / Complete non-physical regression (windows-2025, node 24)` failed. This change starts from the recorded evidence instead of the failure email.

## What Changes

- Reproduce the failure from the recorded jobs, steps and logs, and identify the introducing change or environmental cause.
- Fix the cause without weakening assertions, budgets, timeouts or coverage.
