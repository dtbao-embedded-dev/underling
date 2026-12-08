# Unreleased

> Write every change here as it lands, so the release does not have to be
> reconstructed from git history later. `docs/scripts/tool-release.py` renames this
> file to `<tag>.md` at release time and leaves a fresh copy of this skeleton behind.

### Added

- `delegate` reports progress every 30 seconds through MCP `notifications/progress`:
  iteration, elapsed time, the tool call the subagent is running, files written and
  tokens produced (or "waiting for a model slot" while queued). Long delegations no
  longer look stuck. Sent only when the client passes a progress token.
- `finish` takes an `answer` beside `summary`, and the result shows it under
  `answer:`. The content a task asks for (a list, a table, findings) no longer has to
  share a field with the note on what was done, which is where small models replaced
  it with "I produced the table". A read-only task that finishes with an empty
  answer is sent back once to fill it in.
- Review before finishing: the subagent's first `finish` is sent back with the task,
  the files it wrote and the `git diff --stat`, and it must call `finish` again,
  fixing anything missing first. This catches "done" claims for work that was not
  done, at the cost of one extra model round trip. `review_on_finish: false`
  (`UNDERLING_REVIEW_ON_FINISH`) turns it off; it is skipped when no iteration is left.

### Changed

- The installer asks for every configuration key, not only the endpoint, model, key,
  context window and parallel width. Each question shows the value the plugin has
  saved (read with `claude plugin configure --json`), else the config file's, else
  the server default as `[default <value>]`; Enter keeps it and `-` clears a saved
  value. Every key also has a flag (`--max-iters`, `--review-on-finish`, ...), and
  `--help` lists them with their defaults. Before, a rerun offered only the config
  file's values, so the plugin's own saved settings looked unset.
- The plugin declares every configuration key in its settings (`/config` and
  `claude plugin configure`) and passes each to the server as `UNDERLING_<KEY>`, so a
  value set by the installer or in `/config` reaches the server.

- **Breaking:** the plugin is renamed from `underling` to `subagent` and its MCP
  server from `underling` to `local`, so Claude Code shows the tools as
  "Plugin Subagent Local" instead of "Plugin Underling Underling". Tool ids become
  `mcp__plugin_subagent_local__delegate|outcome|status`, commands `/subagent:*`, and
  the install id `subagent@underling` (the marketplace keeps its name). Update
  permission allowlists and CLAUDE.md rules that name the old ids.
- The installer uninstalls `underling@underling` before installing `subagent@underling`,
  so the old and new plugin never run side by side. Plugin settings stored under the
  old id are not carried over; enter them again or keep them in `~/.underling/config.json`.

### Fixed

- A question or analysis task no longer comes back as a note such as "the table is in my
  final message": the subagent is told the caller receives only the `finish` arguments.
  Text the model writes beside its `finish` call is treated as reasoning: it goes to
  the log (stderr and `log_file`, first 2000 characters) and never into the result.
- The installer's closing hint no longer suggests `/reload-plugins` to load the new
  version: that command keeps the running MCP server, so the old server code went on
  answering. It now says to restart Claude Code or reconnect the server through `/mcp`,
  and the README explains how to tell from `/subagent:status` which server is running.

- Rerunning the installer after pulling new code did not update the plugin: it ran
  `claude plugin update`, which keeps the cached copy while the version is
  unchanged, so Claude Code went on using the old manifest and server. The installer
  now uninstalls an earlier install (`subagent@underling` or the pre-v0.4.0
  `underling@underling`), deletes its cached copies under
  `~/.claude/plugins/cache/underling/`, and installs fresh. The settings it had saved
  are read first and saved again, since an uninstall drops them; the API key cannot
  be read back and has to be entered again. `--uninstall` also deletes the cache.

### Removed
