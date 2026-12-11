---
date: 2026-12-11
---
# Structure

- `src/`: plugin implementation, source readers, domain model, configuration, progression, sheet projection, and UI.
- `tests/`: Vitest tests and source-backed audits.
- `tests/support/`: test source index and helpers.
- `docs/`: product boundaries, Foundry analysis, issues, and historical specifications/plans.
- `external/foundryvtt/`: pinned read-only upstream dnd5e checkout; do not modify or commit source data.
- `external/obsidian/`: read-only public API reference.
- `TEST-Vault/`: local Obsidian development vault; generated bundle is copied to its plugin directory for manual testing.
- `styles.css`, `manifest.json`, `main.ts`: plugin styling, metadata, and bundled entry artifacts.

Source and test modules generally use domain names (for example `class-level-progression.ts` and `class-level-progression.test.ts`).

Additional locations:
- `docs/superpowers/specs/` and `docs/superpowers/plans/`: historical feature designs and implementation plans.
- `.worktrees/`: local worktrees; inspect status before changing related files.
- `.planning/`: GSD project context and codebase intelligence artifacts.
- `styles.css`: plugin-scoped stylesheet.
- `vitest*.config.ts`: standard and audit test configuration.

The Foundry checkout is nested and governed by the explicit read-only/no-commit rules in `AGENTS.md`; do not stage files from `external/foundryvtt/`.
