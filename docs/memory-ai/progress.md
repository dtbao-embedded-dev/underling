---
title: Progress
updated: 2026-12-07
---

# Progress

> Scaffold only; no MCP server code yet.

## What works

- Repo scaffold (init-repo `mcp-server` type), `main` + `developing`, CI and release workflows, `tool-release.py` (selftest OK, version files at v0.0.1).
- LICENSE (PolyForm Noncommercial 1.0.0) and fixed README badge.

## What's left

1. Toolchain: deps, tsconfig, bundler, real build/test scripts, committed lockfile.
2. `delegate` tool and agent loop ([behavior](behavior/delegate-agent-loop.md)).
3. Configuration ([interface](interface/configuration.md)).
4. Plugin manifest, `.mcp.json`, skill, slash commands, hook, agent ([layout](architecture/plugin-layout.md)).
5. GitHub remote (not created) and `main` protection.

## Known issues

- CI fails at `npm ci` until a lockfile is committed.
- Generated `CLAUDE.md` code rule and "Do not" list mention view/presenter layers this type does not have.

## Verification

- 2026-12-07: `tool-release.py --selftest` OK; `--check-tag v0.0.1` OK. No build run (nothing to build).
