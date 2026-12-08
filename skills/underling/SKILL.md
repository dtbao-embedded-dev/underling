---
name: underling
description: Delegate self-contained coding grunt work — codebase searches, boilerplate, repetitive multi-file edits, test scaffolding — to a local LLM subagent through underling's `delegate` MCP tool instead of doing it inline. Use when the user asks to "delegate to the local model/LLM", "offload this", "use underling", or when a task is bulk mechanical work that does not need the main model's judgment.
---

# underling: delegate to a local LLM

`delegate` runs a tool-calling agent on a local model (read, list, grep, write,
edit, shell, all confined to `working_dir`) and returns its answer, a summary, the
files it wrote and `git diff --stat`. The subagent checks its own work once before
it finishes; that is not your review.

## When it fits

- The user asks for the local model, or the work is mechanical and checkable:
  searches, renames, boilerplate, test stubs, format fixes, repetitive edits.
- Not for work that needs this conversation's context, design judgment or subtle
  correctness. The subagent is a fast junior: review what it changed.

## Writing the task

The subagent cannot see this conversation. Each `task` must stand alone:

- the goal and the exact files involved;
- constraints (style, APIs to use or avoid);
- how to verify, e.g. "run `npm test -- calc` and confirm it passes";
- what to report back.

Always pass `working_dir` as an absolute path. Use `read_only: true` for pure
analysis. `profile`, `model`, `temperature` and `max_iters` override the
configuration for one call.

## Parallel work

Independent tasks may be delegated in the same turn; the server runs up to its
`max_parallel` limit and queues the rest. Give parallel tasks non-overlapping
files or separate working directories (for example separate git worktrees).

## After it returns

Read the result. Check the changed files (`git diff`) and run the verification
yourself before telling the user the work is done. Then report the verdict with
`outcome` (`task_key` from the result, the same `working_dir`, `pass` or `fail`).
On `fail`, re-delegate a sharper, narrower task with the same `task_key`. Once a
result says the task is escalated (after `max_failures` failures, 3 by default),
stop delegating it and write the change yourself. If `delegate` reports that the
endpoint is unreachable or no model is configured, tell the user (and suggest
`/subagent:status`) rather than retrying in a loop.
