# Character harness

Run the source-backed creation harness with Node.js 22 and the repository dependencies installed:

```sh
npm run character-harness
```

The command does not open Obsidian. It reads the currently installed Foundry source set from `TEST-Vault/.obsidian/plugins/guided-character-sheet/sources/` and validates provenance against that plugin's `source-sync-manifest.json`. `--vault <path>` selects another vault with the same plugin/source layout. The harness refuses missing, malformed, or incompatible source manifests and never falls back to `external/foundryvtt`.

Each profile replays ruleset, species and species choices, class and class choices, background and background choices, ability scores, then class and background equipment. The choices are kept in `tools/character-harness-seeds.json` so they can be reviewed and changed explicitly. Production source indexes, configuration builders, selectors, document transitions, readiness validation, and JSON parsing are used.

Artifacts are written below `.planning/output/` (or a contained `--output <directory>` override). Every run writes a machine-readable `manifest.json`, `coverage.json`, and normalized `diagnostics.json`, plus a human-readable `summary.md`. Scenario runs put generated, unsupported, incompatible, and failed outcomes in coverage rows; inventory, type-audit, and choice-catalog runs record their discovered options, audited records, or catalogued selection scenario, with detailed catalogs in their mode-specific JSON files. Successful scenario runs also write character JSON. Summaries include ruleset outcome counts, tuple and source-option coverage, choice-source and level grouping, failure categories, affected source options, progression-level findings, and stage/source-linked diagnostics. Generated choice rows retain the choice source; level-choice branches also retain the target level. Character JSON is deterministic for a given profile and source snapshot; the timestamp is manifest-only. A failed profile has no character file and causes a nonzero exit. The output directory is git-ignored.

The default run contains two representative level-one seeds, one per ruleset. It does not run the full matrix or claim to validate level 1–20 progression.

## Inventory and bounded runs

List all supported species, classes, and backgrounds from the selected source snapshot:

```sh
npm run character-harness -- --mode inventory
```

Filter the inventory by ruleset or exact source path, record ID, identifier, or display name:

```sh
npm run character-harness -- --mode inventory --ruleset 2024 --option packs/_source/origins24/species/human.yml
```

Generate a bounded, named profile selection:

```sh
npm run character-harness -- --mode bounded --ruleset 2014 --scenario 2014-human-fighter-acolyte-level-1
```

Inventory mode writes a sorted `inventory.json`. Bounded runs write characters beneath `2014/` or `2024/` in the run directory. Unknown option and scenario filters are reported in the manifest and return a nonzero process status.

## Audit source records by Foundry document type

Use `type-audit` to enumerate the installed source records of a Foundry document type, inspect each record's `system.advancement` container and advancement/configuration types, and run its production source extractor:

```sh
npm run character-harness -- --mode type-audit --type feat
npm run character-harness -- --mode type-audit --type all
npm run character-harness -- --mode type-audit --type background --ruleset 2024
npm run character-harness -- --mode type-audit --type class --ruleset 2014
npm run character-harness -- --mode type-audit --type race
npm run character-harness -- --mode type-audit --type subclass
```

The mode accepts Foundry types `race`, `class`, `background`, `feat`, `subclass`, or `all`. `all` inventories every document type and exercises the production readers for race, class, background, feat, subclass, spell, and equipment-family records in the supported item packs. Class rows also audit the flattened, recursively discovered level-20 class progression through `buildClassConfiguration`, recording unsupported advancement types and unresolved source dependencies. A class-reader recursion limit is reported as an `Unsupported` advancement rather than silently dropping deeper records. Subclasses are audited through their owning production class summary and must appear as a resolved subclass progression dependency. Background rows also inspect every feat actually granted by that background through `buildGrantedFeatConfiguration`, so unsupported grant-choice shapes are reported against the consuming background. It marks source rows outside those readers' supported paths `not-audited`, and marks ruleset/path non-applicability separately; neither is counted as extracted. The report classifies each type as a direct workflow input, an indirect dependency, or not modeled by current character-creation consumers, and names the production consumer used as evidence. This classification is an audit aid, not a claim that all records of that type passed extraction. For equipment-family types, “direct” means records under the production item-summary packs (`items` and `equipment24`); the census may also contain records with those Foundry types in unrelated packs (for example monster attack actions), which remain `not-audited`. The report includes per-type record/extraction counts and two descriptive ratios: source type names with at least one extracted record, and source records with any successful extraction. The census includes Foundry documents outside character creation (such as NPCs and actor records), so neither ratio is a holistic measure of character-creation support. Against the pinned Test Vault snapshot, the four creation-option extractors process 23 race, 24 class, 5 background, and 1,097 feat records; the spell and item counts are recorded by the run report. For feat documents, source extraction is reported separately from `buildGrantedFeatConfiguration`: Foundry uses `type: feat` for several contexts, while that builder specifically models background-granted spell choices. A configuration diagnostic therefore does not by itself mean the source record failed extraction. This report does not claim every advancement type has a production UI configuration.

## Exhaustive option matrix

Preview the ruleset-safe species × class × background product without generating characters:

```sh
npm run character-harness -- --mode exhaustive --dry-run
```

Generate one deterministic candidate for each tuple, or narrow the run while diagnosing a source path:

```sh
npm run character-harness -- --mode exhaustive --ruleset 2024 --species packs/_source/origins24/species/human.yml --class packs/_source/classes24/fighter/fighter.yml --background packs/_source/origins24/backgrounds/acolyte.yml
```

Each tuple gets a coverage row and, when production configuration and readiness validation succeed, a character JSON. Non-success rows carry a typed unsupported, incompatible, or failed classification, a reason, and stage/source-linked diagnostics. Unsupported means the harness cannot satisfy a required source-backed choice or readiness gate; failed means replay encountered an unexpected error. Incompatible is reserved for an explicit source/ruleset incompatibility and is not inferred from exception text. Dry runs write `coverage.json` with `planned` rows; generated runs write `coverage.json`, character files, and `manifest.json` beneath the ignored output root. Filters accept source path, record ID, identifier, or display name. Ruleset families are never crossed.

Exhaustive generation currently chooses one deterministic first-valid path through each creation prompt. It does not yet enumerate every alternate branch of multi-select prompts, equipment alternatives, subclass choices, or spell choices; therefore a successful tuple is evidence for that candidate path, not proof that every character configuration for those options works. The entire matrix was not run during harness development. The current Test Vault inventory dry run enumerated 780 tuples (108 for 2014 and 672 for 2024).

Inspect the production choice prompts for one exact tuple before asking the harness to generate its candidate:

```sh
npm run character-harness -- --mode choices --ruleset 2024 \
  --species packs/_source/origins24/species/human.yml \
  --class packs/_source/classes24/fighter/fighter.yml \
  --background packs/_source/origins24/backgrounds/soldier.yml
```

This writes `choices.json` with source-backed species, class, background, spell, and equipment choices and their available options. The mode requires exactly one ruleset/species/class/background tuple. Use `choice-sweep` to replay individual discovered branches or `choice-cartesian` to plan and replay their product.

Replay each listed scalar option in isolation while leaving the other prompts at deterministic candidate answers:

```sh
npm run character-harness -- --mode choice-sweep --ruleset 2014 \
  --species packs/_source/races/human/human.yml \
  --class packs/_source/classes/fighter.yml \
  --background packs/_source/backgrounds/acolyte.yml
```

The sweep writes one character JSON and manifest row per attempted branch. Multi-select prompts retain the other baseline selections, background language choices are recalculated to avoid collisions when possible, and species/background-feat spell prompts are discovered and replayed under each parent spell list or species selection. It also sweeps spellcasting abilities, every valid 3-point background ability assignment (cap 2), and equipment OR branches. A failed branch is preserved as a diagnostic.

To estimate and replay the Cartesian product of the discovered prompt choices for one exact tuple:

```sh
npm run character-harness -- --mode choice-cartesian --dry-run --ruleset 2024 \
  --species packs/_source/origins24/species/human.yml \
  --class packs/_source/classes24/fighter/fighter.yml \
  --background packs/_source/origins24/backgrounds/soldier.yml
```

The dry run writes `choices.json` with each prompt dimension, dependent parent mapping, branch counts, and the total product. Dimension IDs use escaped slash-separated profile paths so Foundry IDs and source paths containing dots or slashes remain intact. Array-valued multi-select prompts use the required selection size and enumerate every valid k-of-n subset from the discovered option pool. Conditional species and background feat spell choices, class spell choices gated by an item or subclass, and species non-spell choices gated by a selected parent feat are grouped with their parent option so child options do not cross with unrelated parent selections. Product counts use exact integer arithmetic and are written as decimal strings when they exceed JavaScript's safe integer range. Generation uses `--max-scenarios 1000` by default. If the product exceeds the cap, the harness writes the plan and refuses to generate a partial set. Raise the cap for a larger run or explicitly set `--max-scenarios 0` to remove it. Successful runs stream one profile at a time and write each character beneath `choice-cartesian/`; combinations that fail production replay are retained as failed manifest rows. Conditional non-spell descendants in class or background choices and any source relationships not exposed by the production choice builders still require coverage. Review the choice catalog, dependency metadata, and diagnostics before treating a product as complete coverage. Large products can require substantial runtime and disk space.

## Level progression

Audit every class in both source rulesets, or narrow to one ruleset. To audit source-backed tuples, pass any combination of species, class, and background filters. Omitted tuple dimensions expand across all supported options in the selected ruleset(s); without `--ruleset`, the two source families remain separate. A cap prevents unexpectedly large tuple runs:

```sh
npm run character-harness -- --mode progression
npm run character-harness -- --mode progression --ruleset 2014
npm run character-harness -- --mode progression --scenario 2024-human-fighter-soldier-level-1
npm run character-harness -- --mode progression --ruleset 2014 \
  --species packs/_source/races/human/human.yml \
  --class packs/_source/classes/fighter.yml \
  --background packs/_source/backgrounds/acolyte.yml
npm run character-harness -- --mode progression --ruleset 2024 \
  --class packs/_source/classes24/fighter/fighter.yml --max-scenarios 100
```

The all-class command writes one report per class at `progression/<ruleset>/<class>.json`, including class spell progression, source advancement eligibility, support status, and diagnostics for each level. Each level also lists the interactive class prompt kinds, choice counts, and source-backed options currently exposed by the production class configuration. For selected seed profiles or source-backed tuples, the harness replays and validates level-one creation, then rebuilds the character projection at each target level through the production configuration builders. Higher-level JSON retains prior selections that remain eligible and answers newly available prompts with deterministic source-backed candidates. It writes `progression/<scenario>/levels.json` plus parsed character-document projections at `progression/<scenario>/levels/level-NN.json`, using that profile's ability scores. This validates cumulative target-level documents; it does not execute stateful level-up transitions or generate hit-point history. Tuple filters can be partial; the harness expands omitted dimensions and supports both rulesets when `--ruleset` is omitted. `--max-scenarios` defaults to 1000 for filtered tuple runs; exceeding the cap fails before progression output is generated, while `--max-scenarios 0` removes it. Per-level readiness diagnostics identify unsupported or missing selections; a level projection or the overall scenario can therefore be marked unsuccessful even when the document parses. Any unsupported projection or readiness gap returns nonzero while retaining reports.

## Full tuple progression matrix

Use `progression-matrix` to plan or generate level 1–20 projections for every source-backed species × class × background tuple within one or both rulesets. This mode replays the same level-one configuration and readiness gates for each tuple before producing any level projection. Dry-run previews the complete tuple set even when it exceeds the generation cap:

```sh
npm run character-harness -- --mode progression-matrix --dry-run
npm run character-harness -- --mode progression-matrix --ruleset 2024 --dry-run
npm run character-harness -- --mode progression-matrix --ruleset 2024 --class packs/_source/classes24/fighter/fighter.yml --max-scenarios 100
```

Generation is capped at 1000 tuples by default and stops before processing any tuple if the selected matrix exceeds that cap. Raise `--max-scenarios` or set it to `0` to allow a larger run. Each tuple gets a `coverage.json` outcome, a scenario report, and parsed JSON projections for levels that pass readiness. Missing or unsupported source dependencies leave that level incomplete and make the run fail; successful class-only progression projections do not override tuple-level readiness failures. A full run can write many thousands of files, so begin with dry-run and a narrow ruleset/source filter.

## Turning a finding into a regression

Use `summary.md` to locate the failure stage and affected source path, then inspect `manifest.json` and the scenario's level report for the diagnostic. Re-run only that source-backed tuple with explicit ruleset/species/class/background filters so the failure is reproducible without changing seed profiles. Keep generated run files under the ignored `.planning/output/` folder.

Classify the finding before changing production code:

- **Source baseline gap:** the referenced Foundry record or required source pack is absent from the Test Vault download. Confirm the installed snapshot and records first. Do not fill the gap with a copied record or guessed replacement.
- **Reader or adapter gap:** the record exists in the Test Vault source tree, but the production source index cannot resolve or interpret it. Add a small synthetic fixture that preserves only the relevant structure, then test the production reader or adapter.
- **Transformation or readiness defect:** the source record is available, but a production builder, validator, or document parser returns the wrong result. Add a reduced synthetic regression test around that production boundary and re-run the exact harness tuple.

Synthetic fixtures must be authored from scratch and must not contain copied Foundry records. Do not stage `.planning/output/`, the Test Vault, downloaded pack sources, UUID lookup files, or source-sync manifests. After a fix, retain both the targeted regression test and filtered harness result as evidence. A green class-only projection report does not prove every species/class/background character tuple is ready.

To replay newly available class prompt options at their source levels, select any combination of species, class, and background filters. At least one filter is required unless you use a named seed scenario. Omitted selectors expand across matching source options; if no ruleset is provided, both rulesets are considered and never mixed:

```sh
npm run character-harness -- --mode progression-sweep --ruleset 2014 --dry-run \
  --species packs/_source/races/human/human.yml \
  --class packs/_source/classes/fighter.yml
```

Dry runs write `choices.json` with each matched tuple, per-level prompt options, and the combined branch count. Generation uses the same `--max-scenarios` cap as Cartesian mode (default 1000) across all matched tuples and refuses partial output above the cap. Successful branches are parsed through the production character-document path and written beneath `progression-sweep/<ruleset>/<tuple>/level-NN/`; each has a manifest row, and unsupported tuple seeds or class options retain their diagnostics. Multi-selects vary one option at a time while holding the other selected values at deterministic valid candidates; this sweep does not enumerate all multi-select combinations. It includes spell and structured non-spell class prompts revealed by selecting a subclass or item choice. These branches carry the selected parent and child choice, while unrelated choices use deterministic candidates. Class expertise sweeps only choices the character is already proficient in, and ASI sweeps exclude increments that would raise an ability above 20 after earlier default ASIs. Background feat non-spell descendants are not yet supported by the production granted-feat configuration and are reported unsupported when they prevent a valid seed.

Use `progression-cartesian` for the full Cartesian product of class choices available through each target level. Earlier eligible choices are included in every later-level projection. The mode uses production class configuration and character-document validation, and applies `--max-scenarios` across all tuples and target levels. A dry run can enumerate the entire source tuple catalog, or narrow it by ruleset and any combination of species/class/background filters. Generation requires a named seed or at least one tuple filter. The default cap is 1000; dry-run writes the full plan even when it exceeds the cap, and generation refuses an oversized plan before writing partial character outputs:

```sh
npm run character-harness -- --mode progression-cartesian --dry-run
npm run character-harness -- --mode progression-cartesian --ruleset 2014 --dry-run
```

The report distinguishes `totalTuples` in the selected source matrix from `plannedTuples` that produced a usable candidate profile. Dry-run details are streamed to `choices.json` one tuple at a time to avoid retaining all level-specific option sets in memory. A full matrix can still produce a very large output file and take substantial time; filter by ruleset, species, class, or background when reviewing a focused slice.

```sh
npm run character-harness -- --mode progression-cartesian --ruleset 2024 --dry-run \
  --species packs/_source/origins24/species/human.yml \
  --class packs/_source/classes24/bard/bard.yml \
  --background packs/_source/origins24/backgrounds/soldier.yml
```

The plan records combination counts, choice dimensions, unresolved compendium dependencies (`sourceGaps`), and any `conditionalParentGaps` for each target level. Selector tokens such as `skills:acr` are not treated as missing source records; unresolved compendium UUIDs are. Multi-select prompts enumerate all valid k-of-n subsets, cumulative ASI combinations above 20 are excluded, and exposed conditional class children (including spellcasting abilities and ASI assignments) are bundled under their exact parent option across target levels. Generation records an `unsupported` outcome for each unresolved source dependency and skips affected level projections; it also reports a parent option whose required child choices cannot be fully enumerated rather than counting it as successful. Outputs remain target-level projections, not stateful HP-history level-up characters. Source descendants that production class configuration does not expose remain a coverage gap and are not synthesized.
