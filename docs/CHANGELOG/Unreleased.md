# Unreleased

> Write every change here as it lands, so the release does not have to be
> reconstructed from git history later. `docs/scripts/tool-release.py` renames this
> file to `<tag>.md` at release time and leaves a fresh copy of this skeleton behind.

### Added

- `install.sh` (Linux, macOS, WSL, Git Bash) and `install.bat` (Windows) set
  underling up in one command: they detect the OS, shell, Node.js, the Claude Code
  CLI, git and Git Bash, install or update the plugin through `claude plugin`,
  ask for the endpoint URL, model, API key, context window and parallel width
  (checking the endpoint's model list) and save them in the plugin's settings,
  then offer to install the stricter delegation rules in
  `templates/CLAUDE_UNDERLING.md` into `~/.claude/CLAUDE.md` or a project's
  `CLAUDE.md`. They finish by listing what was installed — version, source,
  skills, agent, hook, MCP server, settings and rules file — so a setup can be
  checked without opening Claude Code.
- The rules block is kept between markers, so a rerun updates it in place instead
  of duplicating it; the old file is backed up. `--uninstall` removes the plugin
  and the block, `--dry-run` prints the changing commands, and `--yes` with flags
  (`--base-url`, `--model`, ...) runs unattended.

### Changed

### Fixed

### Removed
