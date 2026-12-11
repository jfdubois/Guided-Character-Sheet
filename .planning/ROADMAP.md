# Roadmap: Foundry Character Creation Validation Harness

## Overview

Build a companion harness that first generates one real character document through the main plugin's source-backed pipeline, then expands to all supported options and valid combinations, checks levels 1–20, and writes reviewable JSON and diagnostics. Exhaustive coverage is a supported mode; it is not required to run the entire matrix during initial implementation.

## Phases

- [x] **Phase 1: End-to-end seed run** - Replay manual selections without Obsidian, using the Test Vault's downloaded source baseline, and generate deterministic character JSON through production logic.
- [x] **Phase 2: Option inventory and bounded outputs** - Enumerate 2014/2024 options and produce reviewable JSON for selectable bounded scenarios.
- [ ] **Phase 3: Exhaustive option and choice matrix** - Enumerate ruleset-safe species/class/background tuples, then expand to every source-defined creation-choice branch. Conditional parent-aware Cartesian coverage and reliable outcome classification remain open.
- [ ] **Phase 4: Level 1–20 progression checks** - Evaluate each generated scenario by level, emit validated level JSON when supported, and report source-backed eligibility gaps.
- [ ] **Phase 5: Analysis and feedback outputs** - Deliver deterministic machine-readable and human-readable reports that feed findings into main-project fixes and regression tests.

## Phase Details

### Phase 1: End-to-end seed run
**Goal:** A developer can invoke the companion harness without Obsidian, replay ruleset → species → class → background → required choices through the main project's real source-to-character path, and inspect character JSON generated from the Test Vault source baseline.
**Mode:** mvp
**Depends on:** Nothing (first phase)
**Requirements:** RUN-01, RUN-03, RUN-04, RUN-05, SIM-01, GEN-01, GEN-02
**Success Criteria** (what must be TRUE):
1. A documented local command runs the harness without opening Obsidian.
2. A seed scenario resolves records from `TEST-Vault/.obsidian/plugins/guided-character-sheet/sources/packs/_source/`, reads snapshot provenance from the plugin manifest, and validates the resulting character document.
3. The generated document contains the selected ruleset, Foundry provenance, and stable species/class/background references required by the main project's model.
4. The scenario explicitly replays the plugin's manual selection sequence: ruleset, species, class, background, and required choices, invoking production configuration and validation logic at each step.
5. Repeating the same seed run produces the same scenario identity and equivalent ordered JSON output; missing Test Vault source data produces a clear failure rather than an external-checkout fallback.
**Plans:** 1 complete (`01-01-PLAN.md`)

### Phase 2: Option inventory and bounded outputs
**Goal:** A developer can inspect source-backed option coverage and generate a manageable output set while iterating on individual adapters.
**Mode:** mvp
**Depends on:** Phase 1
**Requirements:** RUN-02, COV-01, OUT-01
**Success Criteria** (what must be TRUE):
1. The harness lists each supported 2014 and 2024 species, class, and background from the Test Vault's currently installed source with source path, identifier, and ruleset.
2. A developer can filter by ruleset, option identity, or bounded scenario selection without changing source code.
3. Generated scenario JSON files are organized by ruleset and selected options, with level-specific placement available for later progression outputs.
4. Missing source records and invalid option references appear as explicit failures rather than silently disappearing from the inventory.
**Plans:** 1 complete (`02-01-PLAN.md`)

### Phase 3: Exhaustive option and choice matrix
**Goal:** Exhaustive mode can drive all valid compatible option combinations and source-defined creation choice branches through character JSON generation.
**Mode:** mvp
**Depends on:** Phase 2
**Requirements:** COV-02, COV-03, COV-04, OUT-05
**Success Criteria** (what must be TRUE):
1. Exhaustive mode creates scenarios for every valid species × class × background combination within each ruleset without mixing ruleset families.
2. Source-defined creation choices needed to finalize each scenario are enumerated, and scenario IDs make each combination reproducible.
3. Coverage accounting distinguishes discovered, generated, incompatible, unsupported, and failed cases and gives a reason for every non-generated case.
4. Documentation explains exhaustive mode and its output volume; implementation does not require the full matrix to be run during delivery.
**Current delivery:** Tuple inventory, deterministic candidate generation, one-factor choice sweeps, and capped Cartesian replay are available. Array-valued multi-selects enumerate k-of-n subsets; one-factor sweep discovers species and background-feat spell children for each parent selection and enumerates valid background ability assignments. Parent-aware Cartesian generation and explicit incompatible classification remain open; one successful candidate does not prove all choice paths.
**Plans:** TBD

### Phase 4: Level 1–20 progression checks
**Goal:** The harness evaluates each generated character across levels 1 through 20 where supported and clearly diagnoses unsupported progression or eligibility behavior.
**Mode:** mvp
**Depends on:** Phase 3
**Requirements:** LVL-01, LVL-02, LVL-03
**Success Criteria** (what must be TRUE):
1. For each generated scenario, the harness attempts every target level from 1 through 20 using main-project progression logic where available.
2. Each supported level produces a validated character projection or JSON artifact with level-specific source provenance and selections.
3. Unsupported or invalid level results include scenario identity, target level, source references, and the failed stage.
4. Regression checks prove source grants remain hidden below their source eligibility level and become eligible at the correct level.
**Current delivery:** `--mode progression` audits source class progression and prompt eligibility at levels 1–20 for all classes, a seed, or filtered source-backed tuple sets. `--mode progression-matrix` dry-runs the full tuple matrix and generates level 1–20 projections for each selected tuple. Partial species/class/background filters expand within each requested ruleset, and `--max-scenarios` prevents partial tuple runs. Selected tuples are replayed through level-one creation and readiness gates before each level projection; per-level readiness and source advancement outcomes are recorded in machine and human reports. The current Test Vault dry-run enumerates 780 tuples (108 for 2014 and 672 for 2024); bounded generation verified one clean 2014 tuple and one 2024 tuple whose level 3–20 readiness correctly fails on six absent Fighting Style feat sources. `--mode progression-sweep` replays each newly available class prompt option at its source level, one option at a time. The harness emits parsed character-document projections with readiness diagnostics, not finalized level-up characters; hit-point history is not synthesized. This work does not advance the product boundary that guided level-up follows completed level-one creation.
**Plans:** TBD

### Phase 5: Analysis and feedback outputs
**Goal:** A developer can analyze a run's outputs and carry concrete failures back into main-project implementation and regression tests.
**Mode:** mvp
**Depends on:** Phase 4
**Requirements:** OUT-02, OUT-03, OUT-04
**Success Criteria** (what must be TRUE):
1. A run writes machine-readable coverage and diagnostic files plus a human-readable summary grouped by ruleset, scenario, option, level, and failure category.
2. Diagnostics identify the transformation stage and link to the authoritative source paths and identifiers without embedding bulk upstream records.
3. Output artifacts can be reviewed to create synthetic reduced regression cases or tests against main-project adapters and JSON generation.
4. The documented workflow distinguishes harness findings, upstream source incompatibilities, and main-project defects.
**Current delivery:** Run manifests and human-readable summaries include ruleset counts, tuple outcomes, failure stages, affected source references, and per-level projected/readiness/unsupported counts for progression runs. Complete option/combination grouping and a documented workflow that converts a finding into a synthetic main-project regression case remain open.
**Plans:** TBD

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4 → 5

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. End-to-end seed run | 1/1 | Complete | 2026-12-11 |
| 2. Option inventory and bounded outputs | 1/1 | Complete | 2026-12-11 |
| 3. Exhaustive option and choice matrix | 0/TBD | Ready | - |
| 4. Level 1–20 progression checks | 0/TBD | Not started | - |
| 5. Analysis and feedback outputs | 0/TBD | Not started | - |
