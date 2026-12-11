# Phase 2: Option inventory and bounded outputs — Context

**Gathered:** 2026-12-11
**Status:** Ready for planning

## Phase boundary

Expose the options present in the selected Test Vault Foundry source snapshot and let a developer run a small, explicitly selected set of existing creation profiles without editing the runner. Do not add Cartesian/exhaustive scenario generation in this phase.

## Decisions

- Keep the Test Vault manifest and source tree as the only source baseline.
- Add an inventory mode that lists species, classes, and backgrounds for both rulesets with source path, ID, identifier, name, and ruleset.
- Support ruleset and option-identity filters for inventory.
- Support bounded generation by ruleset and explicit scenario ID from reviewed seed profiles; unknown selectors must produce a failure diagnostic instead of silently returning nothing.
- Organize generated character documents beneath ruleset folders and keep manifest provenance and deterministic ordering.
- Keep generated reports under `.planning/output/`; do not copy source YAML into output.

## Discretion

- CLI flag spelling and whether inventory is a single file or separate ruleset files, provided output remains discoverable and deterministic.
- Reuse the existing seed profiles as the initial bounded scenario catalog.

## Deferred

- Full combinations and source-choice branching (Phase 3).
- Levels beyond the level represented by each scenario (Phase 4).
- Grouped analysis report (Phase 5).
