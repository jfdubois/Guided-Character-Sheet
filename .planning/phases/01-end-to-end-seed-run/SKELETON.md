# Walking Skeleton — Foundry Character Creation Validation Harness

**Phase:** 1
**Generated:** 2026-12-11

## Capability Proven End-to-End

A developer can replay one explicit 2014 and one explicit 2024 character creation from the Test Vault's downloaded Foundry records through production domain logic and inspect validated character JSON without opening Obsidian.

## Architectural Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Runtime | Node-based developer command bundled with existing esbuild | Run TypeScript domain modules without Obsidian's UI runtime and avoid a new dependency. |
| Source data | Test Vault plugin source directory plus `source-sync-manifest.json` | Exercise exactly the data snapshot installed by the plugin; preserve commit/version provenance. |
| Domain logic | Import production source index, configuration, selection, and readiness functions | Ensure the harness tests the main project's transformations rather than an independent implementation. |
| Filesystem boundary | Read-only adapter scoped to the Test Vault source; writes only under `.planning/output/` | Keep upstream files untouched and make outputs reviewable and gitignored. |
| Directory layout | `tools/character-harness/` for tool docs and profiles, `tools/` for executable TypeScript entrypoints | Isolate development tooling from plugin lifecycle modules under `src/`. |

## Stack Touched in Phase 1

- [x] Project build and test infrastructure — existing TypeScript, esbuild, and Vitest.
- [x] Source data — real read from Test Vault's installed Foundry source.
- [x] Output persistence — generated JSON and manifest under `.planning/output/`.
- [x] Documented local run command — developer invokes from repository root.
- [ ] Obsidian UI — intentionally excluded.
- [ ] Network/download behavior — intentionally excluded; harness reads already downloaded source only.

## Out of Scope (Deferred to Later Slices)

- Every option inventory and bounded selection filters (Phase 2).
- Exhaustive compatible species × class × background combinations and choice branches (Phase 3).
- Character projections for levels 1–20 (Phase 4).
- Rich grouped analysis reports and regression handoff workflow (Phase 5).
- Plugin runtime integration or UI automation.

## Subsequent Slice Plan

- Phase 2: inventory each available option and run bounded scenarios.
- Phase 3: enumerate every compatible option and choice combination.
- Phase 4: validate level 1–20 progression and eligibility.
- Phase 5: add full reports and feed failures into plugin regression work.
