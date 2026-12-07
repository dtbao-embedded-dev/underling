---
title: Delegate agent loop (planned)
category: behavior
purpose: Planned behaviour and safety constraints of the delegate tool's agent loop.
status: draft
updated: 2026-12-07
source: conversation
confidence: inferred
keywords: delegate, agent loop, working_dir, read_only, finish, semaphore, sandbox, realpath
order: 1
---

# Delegate agent loop (planned)

> `delegate(task, working_dir, read_only, ...)` runs a tool-calling loop on the local model until it calls `finish` or hits a limit, and returns a summary plus a change report.

## Flow

1. Acquire a slot from the concurrency gate (`max_parallel`).
2. Send system prompt + task with the inner tools: read_file, list_dir, grep,
   write_file, edit_file, shell, finish (writes and shell removed when read_only).
3. Execute each tool call inside `working_dir`; feed capped results back.
4. Stop on `finish`, on a reply with no tool call, at `max_iters` or `task_timeout`.
5. Return the summary, files touched and a read-only git change report.

## Constraints found during design

- Context: trim or summarise history to `context_tokens`; without it a small
  local context overflows after a few iterations.
- Windows: a `bash -c` shell needs Git Bash; make the shell configurable.
- Sandbox: lexical path checks are escaped by symlinks; resolve real paths. The
  shell tool is gated, not jailed.
- A backend connection error must be reported to the caller, not retried silently forever.

## See also

- [Configuration](../interface/configuration.md)
