# Phase 3: Exhaustive option and choice matrix — Context

**Gathered:** 2026-12-11
**Status:** Ready for planning

## Phase boundary

Add an exhaustive mode that walks the source-backed ruleset family and emits a deterministic outcome for every species × class × background tuple, while keeping 2014 and 2024 separate. The full matrix is supported but will not be run for this delivery.

## Decisions

- Use only current Test Vault source records and production configuration builders/validators.
- Build stable scenario IDs from ruleset and stable option identities.
- Make exhaustive mode available behind an explicit `--mode exhaustive` command; no default full-matrix execution.
- A tuple either gets a production-validated character JSON or an outcome with stage, source references, and reason.
- Discover source-defined choice requirements during replay; where the harness cannot choose a required branch, report unsupported-choice rather than labeling the tuple successful.
- Include scenario counts by generated, incompatible, unsupported, and failed categories in the manifest.
- Keep outputs under ruleset folders, with source records excluded.

## Discretion

- Use deterministic first eligible selections for the first exhaustive path when a profile does not override a choice; retain each selected value in output for review.
- Provide a dry-run/catalog flag if it helps inspect estimated matrix size before generation.

## Deferred

- Cross-source revision comparisons and grouped human report (Phase 5).
