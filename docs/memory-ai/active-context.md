---
title: Active Context
updated: 2026-12-07
---

# Active Context

> v0 done on `feat/delegate-mcp-server`; waiting for merge/push authorization.

## Current focus

Merge to `developing`, push, protect `main`.

## Recent changes

- 2026-12-07: config, tools, LLM client/gate/context, agent loop + MCP tools, plugin packaging (6 commits on the feature branch).

## Next steps

1. Merge and push when the user authorizes; enable `main` branch protection.
2. Release v0.1.0 with `python docs/scripts/tool-release.py v0.1.0`.

## Active decisions

- TypeScript ([ADR-0001](adr/adr-0001-typescript-over-rust.md)); noncommercial licence ([ADR-0002](adr/adr-0002-noncommercial-license.md)).
- No copied source, no upstream attribution ([rule](rule/no-third-party-source.md)).
- Native fetch instead of an OpenAI SDK; JSON config file; userConfig without defaults.

## Latest checkpoint

- None yet.
