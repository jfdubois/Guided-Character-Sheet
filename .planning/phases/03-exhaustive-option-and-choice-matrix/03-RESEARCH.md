# Phase 3 Research

Inventory mode already obtains the complete per-ruleset species, class, and background option sets through production readers. The matrix size can be estimated as the product of those three family counts per ruleset, and deterministic nested-loop ordering can produce stable IDs.

The production configuration builders provide the authoritative source-defined choice sets. Trait and expertise choices can expose wildcard pools that must be expanded through `SourceIndex.resolveSelector`; item and spell choices expose resolved source dependencies/options. Equipment package trees use OR nodes and semantic selectors. Background language and ability choices have dedicated configuration validators. The runner must call validators after applying a candidate and classify unresolved or unsupported shapes as unsupported, never silently omit them.

The first automation layer should be explicit and conservative. A generated candidate can use a stable first eligible value as a reproducible representative while a later branch expansion enumerates each alternative. The output should preserve the chosen references and include a coverage row for every tuple, so the matrix is useful even when generation is blocked.
