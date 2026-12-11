---
phase: 01
slug: end-to-end-seed-run
status: draft
nyquist_compliant: false
wave_0_complete: true
created: 2026-12-11
---

# Phase 1 — Validation Strategy

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest |
| **Config file** | `vitest.config.ts` |
| **Quick run command** | `npm test -- tests/character-harness.test.ts` |
| **Full suite command** | `npm test` |
| **Estimated runtime** | ~30 seconds |

## Sampling Rate

- **After every task commit:** Run the focused Vitest command for the modified domain or tool.
- **After every plan wave:** Run `npm test` and `npm run build`.
- **Before phase verification:** Run the two seed scenarios against the Test Vault source manifest; do not run exhaustive matrix generation.
- **Max feedback latency:** 30 seconds for focused tests.

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 01-01 | 01 | 1 | SIM-01, GEN-01 | T-01-01 | Source adapter is read-only and confined to the Test Vault source root | integration | `npm test -- tests/character-harness.test.ts` | ❌ W0 | ⬜ pending |
| 01-02 | 01 | 1 | RUN-05, RUN-03 | T-01-01 | Reject invalid/missing manifest and never fall back to external checkout | unit | `npm test -- tests/character-harness.test.ts` | ❌ W0 | ⬜ pending |
| 01-03 | 01 | 1 | GEN-02, RUN-04 | T-01-02 | Write only generated JSON under ignored output root; stable scenario data excludes timestamps | integration | `npm run character-harness` | ❌ W0 | ⬜ pending |

## Wave 0 Requirements

- [ ] `tests/character-harness.test.ts` — synthetic source adapter and manifest error cases.
- [ ] `tests/character-creation-readiness.test.ts` — regression coverage for the extracted shared validator, preserving existing cases.
- [ ] Existing test infrastructure covers framework setup; no dependency installation required.

## Manual-Only Verifications

All Phase 1 behaviors have automated verification. The owner may inspect the generated JSON and manifest in `.planning/output/` after the seed command; this is review convenience, not a phase gate.

## Validation Sign-Off

- [ ] All tasks have automated verification.
- [x] Sampling continuity: every task has a focused test or seed command.
- [x] Wave 0 uses existing Vitest infrastructure.
- [x] No watch-mode flags.
- [ ] `nyquist_compliant: true` after execution verifies all checks.

**Approval:** pending
