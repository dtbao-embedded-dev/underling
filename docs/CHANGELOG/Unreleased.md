# Unreleased

> Write every change here as it lands, so the release does not have to be
> reconstructed from git history later. `docs/scripts/tool-release.py` renames this
> file to `<tag>.md` at release time and leaves a fresh copy of this skeleton behind.

### Added

### Changed

### Fixed

- Opening Claude Code inside a clone of this repository no longer reports a failed
  `underling` MCP server: the server is declared in `.claude-plugin/plugin.json`
  instead of a root `.mcp.json`, which Claude Code also read as the project's own
  MCP config, where `${CLAUDE_PLUGIN_ROOT}` is not set.
- The subagent is told to remove files its own verification created, such as
  `__pycache__`.

### Removed
