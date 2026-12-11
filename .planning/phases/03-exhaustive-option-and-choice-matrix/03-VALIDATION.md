# Phase 3 Validation Strategy

- Add synthetic pure tests for tuple ordering, stable scenario IDs, no cross-ruleset products, and outcome categories.
- Validate an exhaustive dry-run/catalog output has exactly the family-count product for each ruleset and includes every inventoried option in a tuple.
- Test a bounded exhaustive slice from each ruleset through production selection and parse validation.
- Confirm unsupported choice shapes and invalid selected choices become explicit outcome rows, not successes or missing rows.
- Verify output determinism and absence of raw YAML/source documents.
- Build and run focused harness tests; do not execute the full exhaustive matrix.
