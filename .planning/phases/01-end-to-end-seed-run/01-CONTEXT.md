# Phase 1: End-to-end seed run - Context

**Gathered:** 2026-12-11
**Status:** Ready for planning

<domain>
## Phase Boundary

Deliver a developer command that explicitly replays one complete level-one character creation path for both 2014 and 2024 without opening Obsidian, using the Foundry source currently downloaded in the Obsidian Test Vault. The runner reads source provenance from the plugin's `source-sync-manifest.json`, invokes the production source/configuration/validation path, writes reviewable character JSON and a run manifest, and reports failures without using another source checkout as fallback.

</domain>

<decisions>
## Implementation Decisions

### Seed run contract
- Provide a documented repository `npm run` command with CLI flags reserved for later bounded and exhaustive modes.
- Generate one explicit seed scenario for each ruleset so both data families are exercised in the first vertical slice.
- Treat the Test Vault source as required; if missing or invalid, stop with a clear diagnostic naming the required path and manifest.
- Write a run manifest and scenario JSON under `.planning/output/<run-id>/`.

### Manual creation replay
- Model the same sequence as the plugin's manual flow: choose ruleset, species, class, background, then each required choice.
- Seed profiles provide explicit source references and explicit valid selections; do not select the first option silently.
- Pass selections through production configuration builders and validators; do not load a finished character fixture as a substitute for the creation path.
- Generate a complete level-one character document for each seed scenario.

### Source baseline and provenance
- Read Foundry source files from `TEST-Vault/.obsidian/plugins/guided-character-sheet/sources/packs/_source/`.
- Read the exact source snapshot from `TEST-Vault/.obsidian/plugins/guided-character-sheet/source-sync-manifest.json`.
- Never fall back to `external/foundryvtt`; do not copy upstream source records into output.
- Keep character JSON and scenario identity deterministic; run timestamps may appear in the manifest only.

### Run artifacts
- Emit one character JSON per ruleset plus a manifest with source snapshot, scenario identity, and generation status.
- On generation failure, write stage-specific source-linked diagnostics, omit invalid character JSON, and exit nonzero.
- Generated run directories are local analysis artifacts and must be ignored by Git.

### the agent's Discretion
- Choose exact CLI flag names and internal orchestration boundaries while keeping the command simple and reusable for later matrix modes.
- Select concrete valid seed records and choice values from the current Test Vault source, documenting the selected references in the profiles.
- Keep test-specific Node filesystem access isolated to the harness; production plugin code continues using supported Obsidian APIs.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/character-sources.ts`: source readers and indexes for species, classes, and backgrounds.
- `src/foundry-source-catalog.ts`: source catalog and Foundry reference resolution.
- `src/character-model.ts`: character document creation, parsing, and step transitions.
- `src/species-configuration.ts`, `src/class-configuration.ts`, `src/background-ability-configuration.ts`, `src/granted-feat-configuration.ts`, and `src/equipment.ts`: production selection/configuration logic.
- `src/character-level-change.ts` and `src/class-level-progression.ts`: later progression functionality, outside this phase's implemented scope.
- `TEST-Vault/.obsidian/plugins/guided-character-sheet/source-sync-manifest.json`: current source snapshot metadata.

### Established Patterns
- Source provenance is stored as owner, repository, branch, commit, and system version.
- Character documents are validated and sanitized by `parseCharacterDocument()`.
- Source-backed tests and audit helpers are under `tests/` and `tests/support/`.
- Foundry sources and the Test Vault are local ignored data; do not stage their contents.

### Integration Points
- The harness should import production TypeScript domain modules and provide a narrow adapter over the Test Vault filesystem source root.
- Add a package script for the command; keep implementation in a dedicated development tool directory rather than expanding `src/main.ts`.
- Add a Git ignore rule for generated `.planning/output/` files.

</code_context>

<specifics>
## Specific Ideas

This must emulate what a user selects in the plugin's manual flow without opening Obsidian: ruleset first, followed by species, class, background, and all required choices. The Test Vault's currently installed source—not the separate reference checkout—is the baseline.

</specifics>

<deferred>
## Deferred Ideas

- Bounded inventory and selection filters: Phase 2.
- Exhaustive compatible combinations and all source-defined choice branches: Phase 3.
- Level 1–20 projections and eligibility checks: Phase 4.
- Rich grouped reports and regression handoff: Phase 5.

</deferred>
