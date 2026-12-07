---
title: Active Context
updated: 2026-12-07
---

# Active Context

> v0.1.1 shipped; no work in progress.

## Current focus

None. Next candidates are in [progress](progress.md) under What's left.

## Recent changes

- 2026-12-07: v0.1.1 — MCP server declared inline in plugin.json (a root .mcp.json broke Claude Code sessions opened in a clone); subagent told to clean verification leftovers.
- 2026-12-07: v0.1.0 — first release.

## Next steps

1. Pick the next item from progress.md.
2. Release with `python docs/scripts/tool-release.py vX.Y.Z`, then push main, developing and the tag.

## Active decisions

- TypeScript ([ADR-0001](adr/adr-0001-typescript-over-rust.md)); noncommercial licence ([ADR-0002](adr/adr-0002-noncommercial-license.md)).
- No copied source, no upstream attribution ([rule](rule/no-third-party-source.md)).
- Never add a root `.mcp.json`; the server lives in plugin.json `mcpServers`.
- The version is read from package.json at run time, so releases do not touch dist/.

## Latest checkpoint

- None yet.
