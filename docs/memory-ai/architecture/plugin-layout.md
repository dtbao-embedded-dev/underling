---
title: Plugin layout (planned)
category: architecture
purpose: Planned file layout of the Claude Code plugin and its MCP server.
status: draft
updated: 2026-12-07
source: conversation, package.json, docs/scripts/tool-release.py
confidence: inferred
keywords: .claude-plugin/plugin.json, .mcp.json, skills, commands, hooks, agents, dist, VERSION_FILES
order: 2
---

# Plugin layout (planned)

> A Claude Code plugin bundling an MCP server, a skill, slash commands, a hook and a subagent definition; nothing beyond the scaffold exists yet.

## Responsibility

Expose a `delegate` MCP tool so the primary Claude offloads self-contained
grunt work to a local LLM without changing its own model or auth.

## Layout

| Path | Holds | State |
|------|-------|-------|
| `src/` | One module per MCP tool (handler + schema); entry registers them, holds no tool logic | empty (`.gitkeep`) |
| `.claude-plugin/plugin.json` | Plugin manifest with a version field | to add |
| `.mcp.json` | Registers the bundled server via `${CLAUDE_PLUGIN_ROOT}` | to add |
| `skills/` | When and how to delegate, writing self-contained tasks, fan-out | to add |
| `commands/` | Slash commands, e.g. status and manual delegate | to add |
| `hooks/` | UserPromptSubmit nudge (costs tokens every prompt; keep it cheap) | to add |
| `agents/` | Subagent definition that orchestrates delegate calls | to add |
| `dist/` | Committed bundle so a git install runs without a build | to add; un-ignore |

## Dependencies & build

Node 22+ in CI (22 and 24). Expected deps: the TypeScript MCP SDK, an OpenAI
client, a schema validator, a bundler. None is installed yet: `build` and
`test` in `package.json` are `echo` stubs, there is no tsconfig and no lockfile.

## Reproduction notes

- Add `.claude-plugin/plugin.json` to `VERSION_FILES` in
  `docs/scripts/tool-release.py` so releases keep its version in step.
- CI runs `npm ci`, which fails until `package-lock.json` is committed.

## See also

- [ADR-0001](../adr/adr-0001-typescript-over-rust.md)
- [Configuration](../interface/configuration.md)
- [Delegate loop](../behavior/delegate-agent-loop.md)
