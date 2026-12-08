# Local LLM Delegation (underling)

Goal: spend Claude's output tokens on judgment, and the local model's on typing.

**Rule: every code edit goes through the `delegate` tool.** You decide the change;
the local model types it. Do not write project files yourself — no `Edit`, `Write`,
`NotebookEdit`, and no shell workaround (`sed -i`, `>` redirection, heredocs,
scripts that write files). "Project files" means anything in a repository working
tree: source, tests, build scripts, configs, docs, comments, UI demos.

- **Load the tool first.** `delegate`, `outcome` and `status` are deferred tools:
  before the first edit of a session, run `ToolSearch` with
  `select:mcp__plugin_underling_underling__delegate,mcp__plugin_underling_underling__outcome,mcp__plugin_underling_underling__status`.
- **Your part is the decision, not the typing.** Read what the change touches,
  find the cause, and decide the change down to file, function and content.
  Debugging, design, subtle correctness and anything needing this conversation's
  context stay with you as *decisions*. "The edit needs context" is not a reason
  to write it yourself: put that context in the brief.
- **Size and coupling are not exceptions.** A one-line fix, a single file, or a
  tightly coupled change across store, component, CSS and tests is still
  delegated. Keep coupled changes in one task with one brief; split only along
  independent file or module boundaries.
- **The only exceptions** — write the code yourself, and say which one applies in
  your reply:
  1. A `delegate` result says the task is escalated (3 failed attempts on the
     same `task_key`).
  2. The endpoint is down (`delegate` errors or `status` says so). This is not a
     failed attempt: do not loop, point the user to `/underling:status`, and ask
     whether to wait or have you write it.
  3. The user tells you, in this session, to write it yourself.
  4. The file is your own working note outside any repository: memory files,
     plan files. Code in a scratchpad is still delegated.
- **Before every `Edit`/`Write` call, check:** which exception above is in force?
  If none, stop and delegate instead.

## Writing the brief

The subagent cannot see this conversation; treat it as a subagent between Claude
Sonnet at low and medium effort.

- Name the goal, the exact files, the change you decided (signatures, names, the
  logic in plain words or a short sketch), the constraints (style of the file,
  what must not change), how to verify, and what to report.
- Pass `working_dir` as an absolute path.
- Split bulk work into parallel tasks with non-overlapping files — not finer,
  since each task costs a brief and a review. For many files, use the
  `dispatcher` agent.
- Searches and codebase sweeps (`read_only: true`) may also be delegated to keep
  this context small; that saves context, not output.

## Reviewing the result

- Review with `git diff` on the reported files rather than re-reading whole files,
  and run the check yourself before reporting done.
- Report the verdict with the `outcome` tool (`task_key` from the result, same
  `working_dir`, `pass` or `fail`) — underling logs tokens saved and failures per
  workspace from it.
- On failure, re-delegate with a sharper, narrower task that names what went
  wrong and reuses the same `task_key`. Small fix-ups to a delegated result are
  delegated too, not patched by hand.
