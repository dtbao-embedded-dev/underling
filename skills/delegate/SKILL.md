---
description: Run a task on the local LLM subagent right now
argument-hint: <task description>
disable-model-invocation: true
---

Delegate this task to the local LLM with underling's `delegate` MCP tool:

$ARGUMENTS

Before calling, turn it into a self-contained task: name the files involved, the
exact change, constraints and a command that verifies it, because the subagent
cannot see this conversation. Use the current project directory as an absolute
`working_dir`. When it returns, show the summary and the changed files, then
check the changes and run the verification before calling the work done.
