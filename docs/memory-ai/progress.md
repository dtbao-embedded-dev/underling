---
title: Progress
updated: 2026-12-07
---

# Progress

> v0.2.0 released and pushed; the installed plugin logs usage per working directory and escalates repeatedly failing tasks.

## What works

- MCP server with `delegate`, `outcome` and `status`; agent loop, sandbox, shell, gate, context trimming.
- [Usage ledger](behavior/usage-ledger.md): JSONL log of local tokens and briefs, failure counting per task_key, escalation after `max_failures`.
- Plugin (manifest with inline mcpServers, marketplace, 3 skills, dispatcher agent, nudge hook); `claude plugin validate` passes.
- 101 tests (vitest) incl. a stdio MCP test against the bundle that drives a task to escalation.
- Releases v0.1.0, v0.1.1 and v0.2.0 on GitHub; `main` protected (CI `test (22)`/`test (24)` required, no force-push or deletion, admins exempt so `tool-release.py` can push).

## What's left

1. Nudge hook: match Vietnamese prompts and the 'llm local' word order ([gotcha](observations/71675c8ff24accbef8ac902c.md)).
2. Persist attempt counts across server restarts (today they reset; the log file keeps history).
3. Return the actual diff (capped) in delegate results to save the caller a review round trip.
4. MCP progress notifications for long delegations.
5. Per-delegation git worktrees for parallel edits in one repo.

## Known issues

- Claude did not invoke the `underling` skill on its own when asked to "offload to the local model"; it called `delegate` directly. Explicit `/underling:underling` works.
- The shell tool is gated, not jailed.
- `net saved` in status overstates savings: local output includes tool-call JSON and the caller's review cost is not subtracted.
- The nudge hook stays silent for Vietnamese prompts.

## Verification

- 2026-12-07, installed from GitHub (`claude plugin install underling@underling`) against the user's vLLM server: `/underling:status`, `/underling:delegate`, `/underling:underling`, the dispatcher agent (two parallel delegations) and the nudge hook (silent on a plain prompt, context on a bulk prompt) all passed in headless runs.
- v0.2.0 (2026-12-07): CI and Release workflows green; installed plugin after restart ran a read-only delegation (544 out / 3986 in tokens), `outcome pass` was logged, `status` summarized it. Escalation verified only in the stdio MCP test.
- v0.1.1: inside a clone only `plugin:underling:underling` is listed and connected; the project-scope failure is gone.
