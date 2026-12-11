# Phase 3 implementation summary

**Status:** Partial; tuple catalog and representative generation implemented.

## Delivered

- Added an exhaustive, ruleset-separated species × class × background tuple enumerator with stable IDs, source option filters, and a dry-run catalog.
- Added deterministic candidate selections that replay each selected tuple through production source indexes, configuration builders, character transitions, readiness validation, and document parsing.
- Every attempted tuple gets an output coverage row. Successful candidates emit character JSON; unsupported and failed candidates retain diagnostics.
- Documented the current boundary: one first-valid candidate per tuple, not all alternative choice branches. Full Cartesian generation was not run.

## Validation performed

- `npm run build` passed.
- `npm test -- --maxWorkers=1 --minWorkers=1 tests/character-harness.test.ts` passed (5 tests).
- Test Vault dry-run enumerated 780 tuples: 108 for 2014 and 672 for 2024.
- Filtered 2024 Human/Rogue/Acolyte generation passed after avoiding a duplicate Common language selection.
- A 2014 Human slice generated 10 candidates and surfaced 2 unsupported multi-group class-selection cases.
- A selected 2024 Fighter seed passed the progression audit at levels 1–20; the report explicitly records that these are source projections rather than generated level-up character documents.
- All 2014 and all 2024 source classes passed the level 1–20 projection audit from the pinned Test Vault snapshot after adding support for the source's floor-half-level preparation formula. These remain class progression reports, not completed character JSON.
- Selected-seed progression audits now also write parsed level-specific character-document projections and readiness diagnostics. A 2014 Fighter audit confirmed the structural projection path and correctly surfaced missing Ability Score Improvement selections from level 4 onward; those documents are not reported as finalized characters.

## Remaining

- Enumerate alternate source-defined selections and equipment branches, rather than one deterministic candidate.
- Distinguish incompatible triples from other failed cases with explicit compatibility classification.
- Generate or validate source-backed character progression at levels 2–20. Current output is level-one creation data only.
- Produce the phase-five grouped human report and feedback workflow.
