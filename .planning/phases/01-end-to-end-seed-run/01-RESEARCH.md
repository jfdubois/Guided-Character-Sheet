---
phase: 01-end-to-end-seed-run
date: 2026-12-11
---
# Phase 1 Research: End-to-end seed run

## Findings

### Authoritative local source

- The user's baseline is `TEST-Vault/.obsidian/plugins/guided-character-sheet/sources/packs/_source/`.
- Snapshot metadata is `TEST-Vault/.obsidian/plugins/guided-character-sheet/source-sync-manifest.json`; the current manifest records Foundry 6.0.0, branch `6.0.x`, commit `87be26baa3e53a65994c15f06e98630c039ca7ef`, and 4,871 source files.
- `external/foundryvtt/dnd5e` is a separate pinned reference checkout at another commit. It is not a valid fallback for this harness.
- The plugin already validates manifests and snapshots in `SourceStore.readSnapshot()` (`src/source-store.ts`). Its source index is constructed in `src/main.ts` from the plugin `sources` directory.

### Reuse the production creation path

- `createSourceReader()` and `createSourceIndex()` in `src/character-sources.ts` accept a `FoundrySourceCatalogAdapter` and source root. A Node filesystem adapter can point them at the Test Vault without importing the Obsidian view or touching the source files.
- The manual transition order is visible in `src/character-view.ts`: ruleset transition (`withRuleset`), species selection (`withOrigin` then species configuration), class selection (`buildClassConfiguration` then `withClassProgression`), background selection (`withBackground`), and subsequent required selections.
- Production configuration and selection functions live in `src/species-configuration.ts`, `src/class-configuration.ts`, `src/background-ability-configuration.ts`, `src/granted-feat-configuration.ts`, and `src/equipment.ts`.
- `validateCharacterCreationReadiness()` currently lives in `src/character-view.ts`, a module with extensive Obsidian UI dependencies. The CLI cannot safely import that whole module. Extract the pure readiness validator into a domain module and have the view call/re-export it, preserving its behavior. This gives both paths the same validation logic.
- Finalization in `CharacterView.finalizeCharacter()` also computes ability scores, level-one progression, hit points, and mutable state. Phase 1 should reuse shared domain functions for the seed and validate the final document with `parseCharacterDocument()`; do not duplicate finalization formulas in the CLI.

### CLI and build approach

- This is development tooling, not plugin runtime behavior. Node filesystem access is appropriate for reading the explicit local Test Vault baseline and writing only under `.planning/output/`.
- Existing `esbuild` can bundle a TypeScript tool entry and its pure domain imports. Avoid importing modules with runtime `obsidian` dependencies into the Node entry.
- The existing Vitest setup is sufficient. Add focused synthetic tests for manifest/path/error behavior and source-backed integration verification for the two seed profiles.
- Output directories must be specifically ignored; `.planning/` itself is tracked, so add an exact `.planning/output/` ignore rule rather than ignoring all planning artifacts.

### Risk controls

- Treat the source manifest and source records as read-only. Reject traversal and unexpected source roots before reading.
- Do not copy YAML/source records into output. Keep only selected stable references and diagnostics.
- Keep scenario JSON deterministic. Put volatile run timestamps in the run manifest only.
- On failure, retain a failure manifest and stage-specific diagnostics, omit invalid character JSON, and return a nonzero process status.

## Recommended Phase 1 Slice

One command should read the Test Vault manifest and source root, replay one explicit seed for each ruleset through the same selection/configuration functions used by the plugin, run the shared creation-readiness validation, parse and serialize the resulting character documents, and write deterministic JSON plus a run manifest. Missing source data or an unsupported required choice should fail with actionable diagnostics, not produce a partial success.

## Validation Architecture

- **Unit:** Vitest tests against synthetic source adapters and manifest data. Cover source-root resolution, missing/malformed manifest, ruleset-first transitions, required choices, deterministic scenario IDs, failure diagnostics, and no source-write behavior.
- **Source-backed integration:** Use the Test Vault's current source tree and manifest for one explicitly configured 2014 and one 2024 complete seed. Assert that each source reference resolves, shared readiness validation returns no errors, `parseCharacterDocument()` accepts the JSON, and serialization is stable.
- **Build:** `npm run build` checks TypeScript and production bundling; the harness has a separate `npm run character-harness` command.
- **Commands:** `npm test -- tests/character-harness.test.ts`; `npm run character-harness`; `npm run build`; `npm test`.
- **Scope:** Do not run the exhaustive Cartesian option matrix in this phase. Two seed scenarios verify the end-to-end runner only.
