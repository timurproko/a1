# Resource-sensitive incident evidence

These two JSON files are unchanged historical evidence, not current validation receipts.
They were recovered byte-for-byte from `d2d0bdd5^` at
`openspec/changes/archive/2026-09-11-stabilize-resource-sensitive-validation/evidence/`.
PR 986 removed that archive while `resource-sensitive-validation.test.ts` still depended on it.

Keep this test input outside disposable OpenSpec history. The tests retain the original
incident partition, three execution records, timeout policy and fail-closed location controls.
Paths of retired subsystems in these records describe the historical incident only.
