---
date: 2026-12-11
---
# Conventions

- Strongly typed TypeScript; domain types and pure projection functions are preferred for character rules logic.
- Plugin-owned adapters consume Foundry's original fields and preserve stable source references.
- Ruleset is explicit (`2014` or `2024`); paths and source metadata distinguish content families.
- Validate and sanitize persisted documents through `parseCharacterDocument()` in `src/character-model.ts`.
- Keep UI in Obsidian view/modal modules; calculations and data transformations belong in domain modules.
- Follow root `AGENTS.md`: use public Obsidian APIs, avoid private APIs and unsafe DOM insertion, and leave upstream source untouched.
- Tests commonly use Vitest and synthetic records for edge cases; pinned-source tests should exercise actual upstream records.

## Error reporting
Validation paths return clear errors/diagnostics for unsupported or invalid saved selections rather than silently substituting values. Preserve source paths and identifiers so findings are traceable to upstream records.

## Product decisions
Before altering calculations, resource controls, HP, spell usage, advantage, proficiency, expertise, eligibility, or reference behavior, read `docs/character-sheet-product-boundaries.md`. That contract supersedes inferred behavior from the data shape.

## Naming and presentation
UI copy follows sentence case. CSS should use plugin-scoped classes and Obsidian theme variables. Keep `src/main.ts` focused on lifecycle and registration.
