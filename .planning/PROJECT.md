# Foundry Character Creation Validation Harness

## What This Is

A companion, UI independent validation harness for Guided Character Sheet. It drives the main project's existing Foundry source readers, character configuration, and JSON generation path to exercise 2014 and 2024 character options and progression. It produces inspectable character JSON and coverage/diagnostic reports that can be fed back into the main plugin work before UI effort is spent.

The harness is a development and validation tool, not a second character-sheet product. It should not fork Foundry data semantics or introduce a competing source of truth.

## Core Value

Expose missing, incorrect, or unsupported source-to-character transformations through repeatable outputs before they become frontend defects.

## Requirements

### Validated

- ✓ The main project reads Foundry dnd5e source records and stores stable source provenance in plugin-owned character documents — existing implementation.
- ✓ The main project has separate 2014 and 2024 source-aware character creation paths — existing implementation.
- ✓ The main project has source-backed tests and audits as well as focused character and progression tests — existing implementation.
- ✓ The pinned Foundry source checkout and project API reference are local read-only materials governed by `AGENTS.md` — existing repository contract.

### Active

- [ ] A UI independent harness replays the manual creation sequence—ruleset, species, class, background, then required choices—through the main project's production source readers, configuration, validation, and JSON generation path.
- [ ] The harness can enumerate and exercise every supported species, class, and background in both 2014 and 2024 rulesets, including exhaustive compatible combinations when requested.
- [ ] The harness can project/check each generated character at levels 1 through 20 where source and main-project logic support it, and reports unsupported progression explicitly.
- [ ] Generated character JSON preserves ruleset and Foundry provenance, selected source references, and the structure needed by the main project's view models.
- [ ] Output files provide reproducible scenario coverage, generated JSON, and actionable diagnostics linked to source paths and levels.
- [ ] The harness can be run in bounded modes for iteration and exhaustive modes for complete option coverage; the exhaustive mode is designed and documented but does not need to be run during initial development.
- [ ] The workflow documents how findings and validated scenarios feed back into main-project tests and implementation without copying upstream source data into commits.

### Out of Scope

- Obsidian UI automation or replacing the guided creation interface — the harness is explicitly UI independent.
- Building a second character model or duplicating Foundry's schema — the harness must invoke the main project's adapters and preserve upstream semantics.
- Claiming that guided level-up UI or all level-20 behavior is product-ready — product boundaries sequence guided leveling after complete level-one creation; the harness reports current support and gaps.
- Rolling dice, simulating an Actor, resolving actions/spells, or inferring situational outcomes — outside the main product contract.
- Running the full exhaustive matrix as part of this initialization — the deliverable is a harness capable of producing the output files for later analysis.

## Context

The repository is an existing TypeScript Obsidian plugin with Foundry YAML readers, plugin-owned character JSON validation, configuration modules, level-one projection, additional progression modules, Vitest tests, and source-backed audit helpers. The harness baseline is the source currently downloaded by the plugin into `TEST-Vault/.obsidian/plugins/guided-character-sheet/sources/packs/_source/`; its `source-sync-manifest.json` supplies the exact snapshot version and commit. Do not substitute the separate `external/foundryvtt` checkout for this baseline.

Existing tests demonstrate useful building blocks, including `tests/support/pinned-foundry-source.ts`, `tests/character-creation-audit.test.ts`, `tests/pinned-2024-character-creation-audit.test.ts`, `tests/pinned-2024-source-mapping-audit.test.ts`, `tests/character-model.test.ts`, and `tests/class-level-progression.test.ts`. Current audit coverage is finite/sampled; the proposed harness should make exhaustive option coverage available and clearly distinguish enumeration from successfully generated character scenarios.

The project owner's priority is to establish confidence in source data and transformation before investing more time in frontend display. Output artifacts should allow source review and then become inputs to main-project regression tests or adapter fixes.

## Constraints

- **Source authority**: The Foundry source currently installed in the Test Vault is the harness baseline. Do not edit or commit source files from the Test Vault or `external/foundryvtt/`, copied source records, or source-derived bulk indexes/caches.
- **Baseline location**: Read `TEST-Vault/.obsidian/plugins/guided-character-sheet/sources/packs/_source/` and snapshot metadata from `TEST-Vault/.obsidian/plugins/guided-character-sheet/source-sync-manifest.json`. Fail clearly if unavailable; never silently fall back to `external/foundryvtt`.
- **Reuse**: Exercise the main project's production readers, adapters, configuration, and JSON model where possible; avoid a parallel implementation that could validate itself rather than the plugin.
- **Ruleset isolation**: 2014 and 2024 records and references must remain separated and provenance must be retained in reports and generated JSON.
- **Product boundaries**: Read `docs/character-sheet-product-boundaries.md` before changing calculations, eligibility, or progression behavior. The harness is diagnostic and does not redefine product automation.
- **Scale**: Full species × class × background matrices can be large. Exhaustive mode must exist, while output/reporting and bounded subsets should support practical iterative diagnosis.
- **Privacy and execution**: Operate locally on the pinned source tree and generated output. Do not download or execute upstream code.
- **Repository fit**: This is a companion development solution in the main project's repository unless planning reveals a concrete reason to separate it; it feeds validated findings back into the plugin.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Build a UI independent companion harness | Source transformations should be validated before frontend display work | — Pending |
| Support exhaustive combinations of all options | The harness must allow every option to be exercised even if the full matrix is not run during initial development | — Pending |
| Emit reviewable files for generated characters and diagnostics | Findings must be inspectable and reusable by main-project work | — Pending |
| Treat levels 1–20 as validation coverage, with unsupported behavior reported | Source levels can be inspected without claiming the guided level-up product is complete | — Pending |
| Use the Test Vault's downloaded Foundry sources as the baseline | This is the source snapshot actually used by the plugin in its development vault | — Pending |
| Replay creation in manual UI order through production selection logic | This validates the same state transitions while keeping execution UI independent | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `$gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `$gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state (users, feedback, metrics)

---
*Last updated: 2026-12-11 after project initialization*
