# Phase 2 Validation Strategy

- Unit-test deterministic ordering, family/ruleset assignment, identity filtering, unknown-filter diagnostics, and bounded seed selection.
- Run inventory against the current Test Vault and compare totals to the corresponding production source-reader results.
- Run each bounded seed by scenario ID and by ruleset; verify JSON remains parser-valid and output paths are ruleset-organized.
- Verify an unknown scenario or option filter produces a failure manifest and nonzero exit.
- Confirm output contains only source references and metadata, and `.planning/output/` remains ignored.
- Run TypeScript build and the focused harness/source tests.
