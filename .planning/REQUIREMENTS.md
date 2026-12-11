# Requirements: Foundry Character Creation Validation Harness

**Defined:** 2026-12-11  
**Core Value:** Expose missing, incorrect, or unsupported source-to-character transformations through repeatable outputs before they become frontend defects.

## v1 Requirements

### Harness operation

- [x] **RUN-01**: A developer can run the harness from the repository without opening Obsidian or interacting with the plugin UI.
- [x] **RUN-02**: A developer can choose bounded selection filters for quick diagnosis and an exhaustive mode for full option coverage.
- [x] **RUN-03**: Each run records its ruleset, pinned Foundry system version, branch, commit, selected filters, run mode, and harness version.
- [x] **RUN-04**: Repeating a run against the same source revision and options produces deterministically ordered scenario identities and equivalent outputs.
- [x] **RUN-05**: The harness reads the currently installed Foundry source from `TEST-Vault/.obsidian/plugins/guided-character-sheet/sources/packs/_source/` and snapshot metadata from the plugin's `source-sync-manifest.json`; it fails clearly when the baseline is unavailable and does not silently use `external/foundryvtt` instead.

### Option and choice coverage

- [x] **COV-01**: The harness inventories every supported 2014 and 2024 species, class, and background exposed by the main project's source catalog over the Test Vault's currently installed source tree, with stable source references.
- [ ] **COV-02**: Exhaustive mode generates every valid compatible species × class × background combination for each ruleset, while never mixing 2014 and 2024 options.
- [ ] **COV-03**: Exhaustive mode can enumerate source-defined character-creation choice branches for a scenario, including choices needed to finalize the generated character JSON.
- [ ] **COV-04**: Coverage output distinguishes discovered options, generated scenarios, rejected/incompatible combinations, unsupported choices, and failed generation; every omission has an actionable reason.
- [x] **SIM-01**: A scenario replays the manual creation sequence—select ruleset, species, class, background, then required choices—through the same production configuration and validation logic used by the UI, without opening Obsidian.

### Character generation and progression

- [x] **GEN-01**: Each supported scenario is driven through the main project's existing source readers, configuration builders, validation, and character-document generation path rather than a parallel harness-only character schema.
- [x] **GEN-02**: Generated JSON preserves the ruleset, Foundry provenance, selected species/class/background references, configured choices, and schema required by downstream main-project sheet projections.
- [ ] **LVL-01**: The harness can evaluate each generated scenario at every level from 1 through 20 when the main project's source-backed progression logic supports that level.
- [ ] **LVL-02**: A level that cannot be generated or validated is reported with the character scenario, target level, source references, and diagnostic; unsupported behavior is never represented as a successful projection.
- [ ] **LVL-03**: Level checks verify source-defined feature and advancement eligibility boundaries, including that grants do not appear before their source level.

### Review outputs and feedback

- [x] **OUT-01**: Every run writes reviewable character JSON files for generated scenarios, organized so a developer can locate them by ruleset, selected options, and level.
- [ ] **OUT-02**: Every run writes machine-readable coverage and diagnostic output plus a human-readable summary grouped by ruleset, option, combination, level, and failure category.
- [x] **OUT-03**: Diagnostics include source paths and identifiers and identify the stage that failed, without copying bulk upstream source records into generated artifacts.
- [x] **OUT-04**: A developer can use failing scenarios and synthetic/reduced regression cases to feed fixes and tests back into the main plugin project.
- [x] **OUT-05**: Exhaustive mode is implemented and documented, but initial delivery does not require running the full Cartesian matrix.

## v2 Requirements

Deferred until exhaustive v1 generation is stable.

### Automation

- **AUTO-01**: The harness runs automatically in CI when a suitable source checkout is available, with practical limits on exhaustive matrix size.
- **AUTO-02**: The harness compares reports across source revisions and highlights newly introduced or resolved coverage gaps.

## Out of Scope

| Feature | Reason |
|---------|--------|
| Obsidian UI automation | The harness must validate the data path without depending on UI selection or rendering. |
| A separate character schema or rules implementation | The main plugin and Foundry sources remain authoritative; duplicating them could let the harness pass while production behavior is wrong. |
| Claiming guided level-up is complete | Product boundaries defer guided leveling until level-one creation is complete; this harness reports current capability and gaps. |
| Running the entire exhaustive matrix during initial implementation | The harness must make it possible and emit files, but full execution is explicitly not required now. |
| Committing Foundry source, copied source records, or derived bulk indexes | Repository policy prohibits publishing upstream source data and generated derivatives. |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| RUN-01 | Phase 1 | Complete |
| RUN-02 | Phase 2 | Complete |
| RUN-03 | Phase 1 | Complete |
| RUN-04 | Phase 1 | Complete |
| RUN-05 | Phase 1 | Complete |
| COV-01 | Phase 2 | Complete |
| COV-02 | Phase 3 | Partial |
| COV-03 | Phase 3 | Partial |
| COV-04 | Phase 3 | Partial |
| GEN-01 | Phase 1 | Complete |
| SIM-01 | Phase 1 | Complete |
| GEN-02 | Phase 1 | Complete |
| LVL-01 | Phase 4 | Partial |
| LVL-02 | Phase 4 | Partial |
| LVL-03 | Phase 4 | Partial |
| OUT-01 | Phase 2 | Complete |
| OUT-02 | Phase 5 | Partial |
| OUT-03 | Phase 5 | Complete |
| OUT-04 | Phase 5 | Complete |
| OUT-05 | Phase 3 | Complete |

**Coverage:**
- v1 requirements: 20 total
- Mapped to phases: 20
- Unmapped: 0 ✓

---
*Requirements defined: 2026-12-11*
*Last updated: 2026-12-11 after harness output and regression workflow updates*
