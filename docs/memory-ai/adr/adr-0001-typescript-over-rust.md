---
title: ADR-0001 TypeScript over Rust
category: architecture
purpose: Why the MCP server and plugin are written in TypeScript, not Rust.
status: active
updated: 2026-12-07
source: conversation, package.json
confidence: confirmed
verified_at: 2026-12-07
keywords: typescript, rust, mcp-server, dist bundle, language choice
order: 1
---

# ADR-0001 TypeScript over Rust

> The user chose TypeScript (Node 22+) after a side-by-side comparison on 2026-12-07.

## Context

underling is a Claude Code plugin whose MCP server runs an agent loop against a
local LLM. Both TypeScript and Rust were considered.

## Decision

TypeScript, scaffolded as the init-repo `mcp-server` type.

## Rationale

- The workload is I/O-bound on LLM token latency (seconds per turn), so Rust's
  CPU speed is invisible to the user.
- A plugin installed from git runs no build step. TypeScript ships one committed
  bundle (`dist/`) that runs on every OS; Rust would need prebuilt binaries per
  OS/arch, committed or downloaded on first run.
- The official TypeScript MCP SDK is the most mature; the Rust SDK is newer.
- The init-repo skill fully supports `mcp-server` (CI, release, version files).

## Consequences

- Node 18+ must be present where the plugin runs.
- `dist/` must be bundled and committed (or built by an install step) before the
  plugin works when installed from git; `.gitignore` currently ignores `/dist/`.
- Rust advantages given up: ~10x lower idle RAM, single dependency-free binary.

## Alternatives rejected

- Rust: per-OS binary pipeline, hand-made scaffold outside the init skill.
- init-repo `plugin` type: its model/view/presenter layers do not fit a headless server.
