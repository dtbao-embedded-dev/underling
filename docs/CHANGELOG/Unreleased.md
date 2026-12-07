# Unreleased

> Write every change here as it lands, so the release does not have to be
> reconstructed from git history later. `docs/scripts/tool-release.py` renames this
> file to `<tag>.md` at release time and leaves a fresh copy of this skeleton behind.

### Added

- Configuration loaded from `~/.underling/config.json` (or the file named by
  `UNDERLING_CONFIG`), overridden by `UNDERLING_*` environment variables, named
  profiles and per-call arguments. Invalid values are rejected with the key named.
- TypeScript toolchain: `npm run typecheck`, `npm test` (vitest), `npm run build`
  (esbuild bundle `dist/index.js`, committed so a git-installed plugin needs no build).
- Subagent tools: `read_file`, `list_dir`, `grep`, `write_file`, `edit_file`, `shell`
  and `finish`. Every path is confined to the working directory, following symlinks
  and junctions; read-only mode removes the writing tools and the shell. The shell is
  configurable (`shell_path`) and defaults to Git Bash on Windows.

### Changed

- CI runs the typecheck and fails when the committed `dist/` is out of date.

### Fixed

### Removed
