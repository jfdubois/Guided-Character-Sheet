---
date: 2026-12-11
---
# Architecture

## Shape
TypeScript Obsidian plugin organized by domain and UI responsibility. `src/main.ts` registers plugin lifecycle, commands, views, and settings. Domain modules project source-backed character state; Obsidian views render and mutate that state.

## Main data path
Foundry YAML source → source tree/store and catalog (`src/source-tree.ts`, `src/source-store.ts`, `src/foundry-source-catalog.ts`) → source summaries/configuration adapters → plugin-owned character document (`src/character-model.ts`) → level progression and sheet projection (`src/level-one-progression.ts`, `src/class-level-progression.ts`, `src/character-level-change.ts`, `src/character-sheet-model.ts`) → Obsidian view/rendering.

## Domain areas
- Source identity and adaptation: `src/foundry-source-reference.ts`, `src/foundry-utils.ts`, `src/character-sources.ts`.
- Creation configuration: `src/species-configuration.ts`, `src/class-configuration.ts`, `src/background-ability-configuration.ts`, `src/equipment.ts`.
- Character state and progression: `src/character-model.ts`, `src/character-level-change.ts`, `src/class-level-progression.ts`, `src/mutable-character-state.ts`.
- Sheet projection: `src/character-sheet-model.ts` and section-specific `*-sheet-model.ts` modules.
- Obsidian presentation: `src/character-view.ts`, `src/character-sheet-renderer.ts`, modals, and controls.

## Test architecture
`tests/` contains unit tests, source-backed audits, and support helpers such as `tests/support/pinned-foundry-source.ts`. Tests include character creation and class progression coverage.

## Main state transitions
`src/character-model.ts` validates persisted documents and exposes transitions for ruleset, species/origin, class, and background. Configuration builders resolve upstream advancements into plugin-owned selection models. Level change logic in `src/character-level-change.ts` projects class progression and recomputes character state.

## Architectural boundary
Foundry records remain authoritative inputs. Plugin types represent the selections and projections needed by this product; they are not a competing Foundry schema. `docs/character-sheet-product-boundaries.md` constrains automation and delivery sequence.
