# Unreleased

> Write every change here as it lands, so the release does not have to be
> reconstructed from git history later. `docs/scripts/tool-release.py` renames this
> file to `<tag>.md` at release time and leaves a fresh copy of this skeleton behind.

### Added

- `delegate` reports progress every 30 seconds through MCP `notifications/progress`:
  iteration, elapsed time, the tool call the subagent is running, files written and
  tokens produced (or "waiting for a model slot" while queued). Long delegations no
  longer look stuck. Sent only when the client passes a progress token.

### Changed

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
  final message": the subagent is told its `finish` summary is the only text the caller
  receives and must hold the answer itself, and text the model writes beside its `finish`
  call is now kept in front of the summary instead of being dropped.

### Removed
