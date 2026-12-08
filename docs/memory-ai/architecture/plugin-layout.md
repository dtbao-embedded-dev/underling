---
title: Plugin layout
category: architecture
purpose: File layout of the Claude Code plugin and its bundled MCP server, and how it is built.
status: active
updated: 2026-12-07
source: .claude-plugin/plugin.json, src/version.ts, test/version.test.ts, test/plugin.test.ts, vitest.config.ts, .claude-plugin/marketplace.json, skills/underling/SKILL.md, skills/delegate/SKILL.md, skills/status/SKILL.md, agents/dispatcher.md, hooks/hooks.json, hooks/nudge.mjs, scripts/build.mjs, src/index.ts, docs/scripts/tool-release.py, .github/workflows/ci.yml
confidence: confirmed
verified_at: 2026-12-07
keywords: .claude-plugin/plugin.json, mcpServers, userConfig, dist/index.js, VERSION_FILES, dispatcher, nudge.mjs, --plugin-dir
order: 2
---

# Plugin layout

> A Claude Code plugin whose committed bundle `dist/index.js` is a stdio MCP server exposing `delegate`, `outcome` and `status`, plus a skill, two command skills, an agent and a prompt hook.

## Layout

| Path | Holds |
|------|-------|
| `.claude-plugin/plugin.json` | Manifest; `userConfig` asks base_url, model, api_key (sensitive), context_tokens, max_parallel — no defaults, so blanks fall through to the config file. `mcpServers.underling`: `node ${CLAUDE_PLUGIN_ROOT}/dist/index.js`, env `UNDERLING_*` = `${user_config.*}`. Declared inline, never in a root `.mcp.json`: Claude Code reads that file as the project's MCP config when run inside a clone, where `${CLAUDE_PLUGIN_ROOT}` is unset and the server fails |
| `.claude-plugin/marketplace.json` | Single-plugin marketplace, `source: "./"`, no version field |
| `skills/underling` | Model-invoked guidance: when to delegate, writing a self-contained task |
| `skills/delegate`, `skills/status` | `/underling:delegate <task>`, `/underling:status` (`disable-model-invocation`) |
| `agents/dispatcher.md` | Subagent that splits bulk work into parallel delegations, checks results and grades each with `outcome` |
| `hooks/nudge.mjs` | UserPromptSubmit: emits `additionalContext` only for explicit local-model requests or bulk-work wording |
| `src/` | Server source; see [delegate loop](../behavior/delegate-agent-loop.md) and [usage ledger](../behavior/usage-ledger.md) |
| `dist/index.js` | esbuild bundle (ESM, node20, all deps), committed |

## Dependencies & build

Runtime deps: `@modelcontextprotocol/sdk`, `zod`. The model is called with native
`fetch` (no OpenAI SDK). Dev: TypeScript 7 (`tsc --noEmit`), vitest 5, esbuild.
Node 20+ (`AbortSignal.any`). First install without a lockfile needs npm 12
(`npx -y npm@12 install`); with the lockfile any npm works.

## Reproduction notes

- CI fails when `dist/` differs from a fresh build: rebuild and commit it with every source change.
- MCP tool names in Claude Code: `mcp__plugin_underling_underling__delegate` / `__outcome` / `__status` (`__outcome` confirmed in the installed v0.2.0, 2026-12-07).
- `tool-release.py` VERSION_FILES = package.json, package-lock.json, .claude-plugin/plugin.json (+ README badge). The server reads its version from package.json at run time (`src/version.ts`), so a release leaves `dist/` unchanged.
- `claude plugin validate .` passes; its one warning (root CLAUDE.md not loaded as plugin context) is intended.

## See also

- [ADR-0001](../adr/adr-0001-typescript-over-rust.md)
- [Configuration](../interface/configuration.md)
