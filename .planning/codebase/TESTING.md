---
date: 2026-12-11
---
# Testing

## Framework and commands
Vitest. `npm test` runs the suite; `npm run audit:2024` and `npm run audit:2024:mapping` run focused audit configs. `npm run build` performs TypeScript checking and production bundling.

## Existing patterns
- Unit tests are in `tests/*.test.ts` and generally pair with domain modules.
- `tests/support/pinned-foundry-source.ts` builds an index over the local pinned Foundry YAML corpus.
- Source-backed tests include `tests/pinned-foundry-source.test.ts`, `tests/character-creation-audit.test.ts`, `tests/pinned-2024-character-creation-audit.test.ts`, and `tests/pinned-2024-source-mapping-audit.test.ts`.
- Progression tests include `tests/class-level-progression.test.ts`, `tests/class-level-preview.test.ts`, and `tests/character-level-change.test.ts`.

## Gap related to the proposed backbone
The repository already tests many focused calculations and audits actual source mappings. The reviewed inventory does not show a single command that drives every supported class/background/species combination from Foundry source through a complete finalized JSON document, then snapshots/checks each level 1–20 with actionable missing-data diagnostics. This is the natural harness-level increment.

## Safety
Never commit Foundry source content or generated source indexes/caches. Fixtures must be synthetic unless a test reads the ignored local pinned source checkout directly.

## Audit output
The creation audit emits JSON and grouped Markdown diagnostics to support source review; `docs/character-creation-known-issues.md` records audit history and examples. It currently reports finite sampled coverage rather than exhaustive Cartesian coverage of each class, background, species, and level.

## Useful workflows
1. Run focused unit tests while changing a domain adapter.
2. Run source-backed audits against the pinned checkout to catch real-record shape and relationship gaps.
3. Run the full suite and production build for integration handoff.
4. Copy the production bundle to `TEST-Vault/.obsidian/plugins/guided-character-sheet/main.js` before manual Obsidian validation.

The project instructions prohibit adding or running tests unless requested; follow the current user request and workflow authorization when choosing verification steps.
