---
title: Progress
updated: 2026-12-07
---

# Progress

> v0.1.1 released and pushed; the plugin installs from GitHub and works end to end.

## What works

- MCP server with `delegate` and `status`; agent loop, sandbox, shell, gate, context trimming.
- Plugin (manifest with inline mcpServers, marketplace, 3 skills, dispatcher agent, nudge hook); `claude plugin validate` passes.
- 81 tests (vitest) incl. a stdio MCP test against the bundle.
- Releases v0.1.0 and v0.1.1 on GitHub; `main` protected (CI `test (22)`/`test (24)` required, no force-push or deletion, admins exempt so `tool-release.py` can push).

## What's left

1. MCP progress notifications for long delegations.
2. Per-delegation git worktrees for parallel edits in one repo.

## Known issues

- Claude did not invoke the `underling` skill on its own when asked to "offload to the local model"; it called `delegate` directly. Explicit `/underling:underling` works.
- Generated CLAUDE.md code rule and "Do not" list still mention view/presenter layers this project does not have.
- The shell tool is gated, not jailed.

## Verification

- 2026-12-07, installed from GitHub (`claude plugin install underling@underling`) against the user's vLLM server: `/underling:status`, `/underling:delegate`, `/underling:underling`, the dispatcher agent (two parallel delegations) and the nudge hook (silent on a plain prompt, context on a bulk prompt) all passed in headless runs.
- v0.1.1: inside a clone only `plugin:underling:underling` is listed and connected; the project-scope failure is gone.
