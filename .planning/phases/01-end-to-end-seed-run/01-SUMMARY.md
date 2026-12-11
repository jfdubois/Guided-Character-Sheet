# Phase 1 Summary: End-to-end seed run

**Completed:** 2026-12-11

## Delivered

- Extracted `validateCharacterCreationReadiness` and background language-option derivation into a pure domain module; the Obsidian view continues to re-export and call the same logic.
- Added a read-only Node adapter for the selected Test Vault. It validates the source sync manifest with the production `SourceStore`, uses the manifest branch and snapshot, and has no external-checkout fallback.
- Added explicit 2014 and 2024 level-one profiles. The runner follows ruleset → species → class → background → configured choices, ability scores, equipment, readiness validation, and character JSON parsing.
- Added `npm run character-harness`, failure manifests, deterministic per-scenario JSON, run provenance, output path containment, `.planning/output/` ignore, and developer documentation.

## Verification

- `npm run character-harness`: both seeds passed using Foundry 6.0.0, branch 6.0.x, commit `87be26baa3e53a65994c15f06e98630c039ca7ef` from the Test Vault manifest.
- Repeated runs: both character documents were equivalent for the same source snapshot and profiles.
- Missing-vault run: produced a failure manifest, omitted character JSON, and returned nonzero.
- `npm run build`: passed.
- `npm test -- --maxWorkers=1 --minWorkers=1`: 65 files and 1,040 tests passed. Default parallel execution had unrelated source-heavy five-second timeouts; constrained workers completed cleanly.
- Generated outputs were confirmed ignored. No upstream source files were added.

## Scope note

This phase establishes the level-one manual-choice replay and validated character document. Bounded inventories, exhaustive choice enumeration, and level 1–20 progression remain in later phases.
