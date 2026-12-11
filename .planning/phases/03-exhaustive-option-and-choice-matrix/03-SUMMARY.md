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
- Selected-seed progression audits now also write parsed level-specific character-document projections and readiness diagnostics. The selected-profile path rebuilds class configuration at each level and supplies deterministic valid answers for newly eligible class prompts, including ability score improvements.
- The 2014 Fighter seed replay passed readiness through levels 1–20. The 2024 Fighter exposed unresolved source dependencies on its level-3 advancement, retained as actionable diagnostics rather than a success. Neither profile's projections are represented as finalized characters because hit-point history is not generated.
- Added a filtered `choices` mode that catalogs production species/class/background prompts, selectable source options, spell options, and equipment branches for one exact tuple. It is an inspection artifact; alternate branch replay remains open.
- Added `choice-sweep` for one-prompt-at-a-time production replay on a filtered tuple, including equipment OR alternatives, spellcasting abilities, background ability assignments, and dependent species spell prompts. The 2014 Human/Fighter/Acolyte slice generated 72 of 73 branches; a source-listed Common selection failed the production duplicate-language validator because Human already grants Common. The 2024 Human/Fighter/Soldier slice generated all 146 branches.
- Added capped `choice-cartesian` planning and streaming replay. Multi-select array dimensions now use the baseline selection size to count and enumerate k-of-n subsets. A Test Vault dry run of 2024 Human/Fighter/Soldier found 660,853,380,464,640 combinations; the default cap wrote the plan without generating a partial set. Full product execution remains intentionally unrun.
- Extended `choice-sweep` to re-catalog dependent species spell prompts for each parent species choice and replay child spell and ability options under that parent. The 2024 Human/Fighter/Soldier sweep generated all 175 branches, including the Human Magic Initiate spell-list, spell, and casting-ability prompts.
- Extended the same sweep to background granted-feat spell lists. The 2024 Human/Fighter/Sage slice generated all 289 branches, including child spells under Cleric, Druid, and Wizard lists, with zero failed rows.
- Background ability branches now enumerate every assignment consistent with the production configuration's 3-point total and per-ability cap of 2. Branch IDs include a stable hash so long option labels cannot collide after truncation. The updated Sage slice generated 293/293 distinct scenarios, including all seven eligible distributions over its three allowed abilities.
- Progression mode now accepts one exact source-backed ruleset/species/class/background tuple in addition to named seed profiles, so any inventoried tuple can be tested through levels 1–20 without editing the seed file.
- Progression reports now include each level's interactive class prompt kinds, counts, and resolved source-backed options from the production class configuration. The selected 2014 Fighter tuple produced all 20 projections with this prompt catalog.
- Added capped `progression-sweep` to replay each newly available class prompt option at its source level through the production character-document parser. The 2014 Human/Fighter/Acolyte slice generated 162/162 branch documents successfully. Multi-select options are varied individually; dependent class choices and complete multi-select products remain open.
- `progression-sweep` now accepts any combination of `--species`, `--class`, and `--background`; omitted dimensions expand across matching tuples, with one shared scenario cap and a dry-run plan. A partial 2014 Human/Fighter dry run resolved its matching tuple and emitted the plan without generating characters.
- Added a safe-integer guard for combination estimates and documented the generation cap, output behavior, and remaining conditional-choice limits.

## Remaining

- Encode parent-child dependencies in Cartesian replay.
- Distinguish incompatible triples from other failed cases with explicit compatibility classification.
- Generate or validate source-backed character progression at levels 2–20. Current output is level-one creation data only.
- Produce the phase-five grouped human report and feedback workflow.
