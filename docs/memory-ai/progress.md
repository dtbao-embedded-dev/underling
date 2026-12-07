---
title: Progress
updated: 2026-12-07
---

# Progress

> v0 implemented on `feat/delegate-mcp-server`; not yet merged or pushed.

## What works

- MCP server with `delegate` and `status`; agent loop, sandbox, shell, gate, context trimming.
- Plugin packaging (manifest with inline mcpServers, marketplace, 3 skills, dispatcher agent, nudge hook); `claude plugin validate` passes.
- 78 tests (vitest) incl. a stdio MCP test against the bundle; live runs on the user's vLLM server.

## What's left

1. Merge `feat/delegate-mcp-server` into `developing`; push `main` + `developing`; protect `main`.
2. First release (v0.1.0) once merged.
3. Possible: MCP progress notifications for long delegations; per-delegation worktrees.

## Known issues

- Generated CLAUDE.md code rule and "Do not" list still mention view/presenter layers this project does not have.
- The shell tool is gated, not jailed.

## Verification

- 2026-12-07: npm ci, typecheck, 78/78 tests, build with no dist diff, tool-release --check-tag v0.0.1, plugin validate — all pass.
