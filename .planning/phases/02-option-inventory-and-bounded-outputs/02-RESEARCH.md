# Phase 2 Research

The production `SourceReader` already exposes ruleset-specific `listOrigins`, `listClasses`, and `listBackgrounds`; `SourceIndex` exposes references with `sourcePath`, `pack`, `type`, `id`, optional `identifier`, and `name`. These are sufficient for source inventory without reading or serializing raw Foundry records.

The phase-one runner is the bounded generator: it replays a named profile through the production builders and readiness validator. Add filtering before replay, preserve profile declaration order for selected runs, and sort inventory by ruleset, family, source path, then identifier for stable diffs. A requested ruleset or option identity that matches nothing should be represented as a manifest diagnostic and nonzero exit.

The current phase-one manifest and JSON artifact contract can be extended compatibly with a `mode`, `selectedFilters`, and inventory artifact reference. Inventory mode should emit a compact index, never source YAML or a whole source record. Bounded character output should use `2014/` and `2024/` paths.
