---
date: 2026-12-11
---
# Integrations

## Obsidian
The product is an Obsidian plugin. Lifecycle, vault access, commands, views, settings, and UI are integrated through `obsidian` APIs from `src/main.ts` and service modules.

## Foundry dnd5e source
`src/foundry-source-catalog.ts`, `src/source-store.ts`, `src/source-tree.ts`, and `src/foundry-source-reference.ts` read and identify Foundry records. Runtime downloads are user-requested from the public GitHub repository; `README.md` documents this behavior. Source definitions are data, never executable plugin code.

The development baseline is the pinned checkout in `external/foundryvtt/dnd5e`, version 6.0.0 on branch 6.0.x. The source repository contains parallel 2014 and 2024 content families; see `docs/foundry-repository-analysis.md`.

## Persistence
Plugin settings use Obsidian plugin data. Character documents and downloaded source are user-visible local vault content managed through plugin-owned storage modules.

## No other external services
No accounts, telemetry, or server-side application services are identified. Network access is limited to requested source downloads.

## Test source dependency
Source-backed Vitest cases use the local `external/foundryvtt/dnd5e/packs/_source` tree. This is a developer checkout, not a committed fixture, and source-derived bulk data must not be copied into test outputs.

## Source version and ruleset separation
The plugin stores Foundry version, branch, and commit provenance with character records. Separate content directories represent 2014 and 2024 rules. A creation harness should include that provenance in each generated scenario and fail loudly for cross-ruleset references.
