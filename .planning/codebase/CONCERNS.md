---
date: 2026-12-11
---
# Concerns

## Product sequencing
`docs/character-sheet-product-boundaries.md` defines complete level-one creation as the active baseline and defers guided level-up workflows until that baseline is complete. A level 1–20 harness should be framed as source/projection validation and diagnostics; it must not imply that interactive leveling or unsupported automation is already approved.

## Data authority and coverage
The 2014 and 2024 Foundry records are distinct, often differently structured families. Testing must prove references resolve within the selected ruleset and must report unsupported/missing source semantics instead of silently fabricating values.

## Existing progression scope
`src/level-one-progression.ts` explicitly projects level one. Other modules (`src/class-level-progression.ts`, `src/character-level-change.ts`) implement additional progression paths, so a new all-level evaluator must establish whether these compose into valid character documents without widening product behavior.

## Source-backed test maintenance
The pinned source tree is local reference data and may be absent in clean checkouts. Source-backed checks need a clear prerequisite/skip or actionable failure, and test outputs must not embed source records or create committed derived indexes.

## Known issue inventories
Review `docs/character-creation-known-issues.md`, `docs/charlie-known-issues.md`, and `docs/character-sheet-handover-gaps.md` before defining coverage and success criteria.

## Specific prior audit signals
The creation audit history records finite coverage (including 14 species, 12 classes, and 4 backgrounds in one earlier run), and documents prior future-level eligibility defects. Treat these as seeds for regression cases, not proof of exhaustive coverage. Re-check current audit status before turning historical counts into acceptance criteria.

## Proposed harness risk
Full combinations can grow quickly, especially once class choices, spells, equipment, and subclass timing are included. Separate exhaustive source-shape enumeration from representative finalized character configurations; report unsupported choices explicitly and avoid claiming every choice was fully simulated when only records were enumerated.
