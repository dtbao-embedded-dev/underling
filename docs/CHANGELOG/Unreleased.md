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
- OpenAI-compatible backend client over `fetch`: per-request timeout, retries with
  backoff on network errors, 429 and 5xx, `extra_body` passthrough, model listing that
  reads the server's context length when it reports one.
- Concurrency gate: at most `max_parallel` delegations reach the model server at once;
  the rest queue in arrival order.
- Context budget: old tool output is elided, then old turns dropped, so a long
  delegation stays inside the model's context window.
- MCP server (stdio) with two tools. `delegate` runs a task on the local model in a
  tool-calling loop until it calls `finish`, answers without a tool twice, reaches
  `max_iters` or exceeds `task_timeout`, and returns the summary, files written and
  `git diff --stat`. `status` shows the endpoint health, the context window in use
  (configured, reported by the server, or the 32768 fallback), the running/queued
  delegations and the effective configuration with the API key masked.
- Claude Code plugin packaging: install with
  `/plugin install underling --marketplace dtbao-embedded-dev/underling`. Settings for
  endpoint, model, API key, context window and parallel width are asked at install;
  blank ones fall back to the config file. Ships the `underling` skill, the
  `/underling:delegate` and `/underling:status` commands, a `dispatcher` agent and a
  `UserPromptSubmit` reminder that stays silent unless a prompt asks for the local
  model or describes bulk mechanical work.

### Changed

- The release script keeps `.claude-plugin/plugin.json` and `package-lock.json` at
  the same version as `package.json`. The server reads its version from
  `package.json` at run time, so a release never changes the committed bundle.
- Node.js 20 or later is required (was 18).
- CI runs the typecheck and fails when the committed `dist/` is out of date.

### Fixed

### Removed
