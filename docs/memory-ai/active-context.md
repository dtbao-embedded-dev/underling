---
title: Active Context
updated: 2026-12-07
---

# Active Context

> v0.2.0 shipped; no work in progress.

## Current focus

None. Next candidates are in [progress](progress.md) under What's left.

## Recent changes

- 2026-12-07: v0.2.0 — usage ledger (`~/.underling/usage.jsonl`), `outcome` tool, `task_key`, escalation after `max_failures` (3); delegate results report local tokens; status sums the log per working_dir. See [usage ledger](behavior/usage-ledger.md) and [session](sessions/c294a3d704c56fd44fc27e53.md).
- 2026-12-07: v0.1.1 — MCP server declared inline in plugin.json (a root .mcp.json broke Claude Code sessions opened in a clone); subagent told to clean verification leftovers.
- 2026-12-07: v0.1.0 — first release.

## Next steps

1. Pick the next item from progress.md.
2. Release with `python docs/scripts/tool-release.py vX.Y.Z`, then push main, developing and the tag.

## Active decisions

- Delegation is the default for code writing; the caller writes code itself only after a task is escalated ([decision](observations/e0e4d29164dfd9d71e965f21.md)).
- TypeScript ([ADR-0001](adr/adr-0001-typescript-over-rust.md)); noncommercial licence ([ADR-0002](adr/adr-0002-noncommercial-license.md)).
- No copied source, no upstream attribution ([rule](rule/no-third-party-source.md)).
- Never add a root `.mcp.json`; the server lives in plugin.json `mcpServers`.
- The version is read from package.json at run time, so releases do not touch dist/.

## Latest checkpoint

- [usage-ledger-v0.2.0-2026-12-07](sessions/c294a3d704c56fd44fc27e53.md)
