---
title: Delegate agent loop
category: behavior
purpose: What one delegate call does, how it ends, and the sandbox and context rules it enforces.
status: active
updated: 2026-12-07
source: src/agent.ts, src/mcp/delegate.ts, src/mcp/status.ts, src/context.ts, src/context-window.ts, src/gate.ts, src/llm.ts, src/sandbox.ts, src/shell.ts, src/tools/index.ts, src/tools/types.ts, src/tools/read-file.ts, src/tools/list-dir.ts, src/tools/grep.ts, src/tools/write-file.ts, src/tools/edit-file.ts, src/tools/shell.ts, src/tools/finish.ts, src/log.ts, src/git-report.ts, test/agent.test.ts, test/mcp.test.ts, test/tools.test.ts, test/sandbox.test.ts, test/context.test.ts, test/gate.test.ts, test/llm.test.ts
confidence: confirmed
verified_at: 2026-12-07
keywords: runDelegation, LocalUsage, delegate, status, finish, answered, max_iters, task_timeout, trimToBudget, createGate, openSandbox, resolveShell, gitChangeReport
order: 1
---

# Delegate agent loop

> `delegate` waits for a gate slot, then runs `runDelegation`: a tool-calling loop on the local model that returns status, summary, files written and `git diff --stat`.

## Flow

1. `applyCall` resolves profile and overrides; a ConfigError returns `isError`.
2. `gate.run` (FIFO, `max_parallel` permits) bounds concurrent delegations.
3. Refuse with status `error` if no model or `working_dir` is not a directory.
4. Tools: read_file, list_dir, grep, finish; plus write_file, edit_file, shell unless
   read-only (shell only if one resolves: `shell_path`, Git Bash on Windows, bash/sh).
5. Each iteration: trim history to budget, POST chat completion (timeout, retries on
   network/429/5xx), append the assistant message (content + tool_calls only — no
   provider reasoning), run each call, append tool results.
6. End states: `finished` (finish called), `answered` (two replies without tools —
   one nudge in between), `max_iters`, `timeout` (task_timeout aborts the request),
   `error` (backend failure; MCP result `isError`).
7. The result also carries `usage` (local input/output tokens, `estimated` flag);
   `delegate` records it and the attempt in the [usage ledger](usage-ledger.md).

## Rules

- Sandbox: lexical check, then realpath of the deepest existing ancestor must be
  inside the real root; symlinks/junctions out are refused (case-insensitive on Windows/macOS).
- edit_file needs exactly one match; replacement is literal.
- Tool output capped at `tool_result_cap`; malformed tool arguments return an error to the model.
- Context budget = window − max_tokens − tool schema estimate. Old tool output is
  elided first, then whole old turns dropped; system, task and latest turn kept. The
  estimate (chars/4) is calibrated by the server's `usage.prompt_tokens`.
- Shell runs async with a tree-killing timeout.
- stdout carries only JSON-RPC; logs go to stderr and optional `log_file`.

## Live evidence (2026-12-07)

Against the user's vLLM server: direct MCP run finished a two-file task in 7
iterations / 23 s with server-detected 262144-token window; a headless Claude Code
run with `--plugin-dir` delegated and verified a file in 6 iterations.
