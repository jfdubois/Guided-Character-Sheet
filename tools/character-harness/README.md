# Character harness

Run the source-backed creation harness with Node.js 22 and the repository dependencies installed:

```sh
npm run character-harness
```

The command does not open Obsidian. It reads the currently installed Foundry source set from `TEST-Vault/.obsidian/plugins/guided-character-sheet/sources/` and validates provenance against that plugin's `source-sync-manifest.json`. `--vault <path>` selects another vault with the same plugin/source layout. The harness refuses missing, malformed, or incompatible source manifests and never falls back to `external/foundryvtt`.

Each profile replays ruleset, species and species choices, class and class choices, background and background choices, ability scores, then class and background equipment. The choices are kept in `tools/character-harness-seeds.json` so they can be reviewed and changed explicitly. Production source indexes, configuration builders, selectors, document transitions, readiness validation, and JSON parsing are used.

Artifacts are written below `.planning/output/` (or a contained `--output <directory>` override). Each run has one character JSON per successful profile and a `manifest.json` containing the source snapshot and any stage diagnostics. Character JSON is deterministic for a given profile and source snapshot; the timestamp is manifest-only. A failed profile has no character file and causes a nonzero exit. The output directory is git-ignored.

The initial run contains only two representative level-one seeds, one per ruleset. It is not exhaustive option coverage or level 1–20 validation; later project phases extend the same replay path for bounded option matrices and progression.
