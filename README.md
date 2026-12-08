# underling

![Version](https://img.shields.io/badge/version-v0.4.0-blue)
![License](https://img.shields.io/badge/license-PolyForm--Noncommercial--1.0.0-green)
![MCP](https://img.shields.io/badge/MCP-server-8A2BE2)
![Node](https://img.shields.io/badge/Node-20%2B-339933)

Claude Code plugin that delegates self-contained coding tasks to a local LLM subagent over an OpenAI-compatible endpoint via MCP.

## Background

Claude Code is the right tool for judgment; it is an expensive one for grunt work.
underling lets it hand a self-contained task — a codebase sweep, boilerplate, a
repetitive edit across files, test scaffolding — to a model running on your own
hardware. The primary session keeps its own model and login; underling is just an
MCP tool it can call.

Each `delegate` call runs a tool-calling agent loop on the local model. The
subagent can read, list, grep, write and edit files and run shell commands, all
confined to one working directory, until it calls `finish`. Claude gets back a
summary, the files written and `git diff --stat`, and should review them: the
subagent is a fast junior, not a trusted senior.

Any server that speaks the OpenAI `/v1/chat/completions` protocol with tool calling
works: vLLM, llama.cpp `llama-server`, Ollama, LM Studio, a LiteLLM gateway.

```text
Claude Code ── delegate(task, working_dir) ──► underling MCP server
                                                 │ concurrency gate (max_parallel)
                                                 ▼
                                   agent loop on the local model
                     read_file · list_dir · grep · write_file · edit_file · shell · finish
                                                 │
                     ◄── summary + files written + git diff --stat
```

## Install

### Requirements

| Tool | Version | Notes |
|------|---------|-------|
| Claude Code | 2.1.275+ | For the one-step install line; older versions use the two-step form |
| Node.js | 20+ | Runs the bundled server `dist/index.js` |
| A local model server | — | OpenAI-compatible, with tool calling enabled (vLLM needs `--enable-auto-tool-choice` and a `--tool-call-parser`) |
| Git Bash | — | Windows only, for the subagent's `shell` tool; or set `shell_path` |

### With the installer (Windows, Linux, macOS)

From a clone, one command does the whole setup:

```bash
./install.sh            # Linux, macOS, WSL, Git Bash
```

```bat
install.bat             :: Windows cmd or PowerShell
```

It runs four steps and stops at the first one that cannot succeed:

1. **Detect** — OS and version, shell, Node.js (20+ required), Claude Code CLI
   (required), git, and on Windows Git Bash (the subagent's `shell` tool needs it),
   plus whether underling is already installed.
2. **Install the plugin** with the Claude Code CLI: reuses the `underling`
   marketplace when it exists, else adds this folder (`--github` adds the GitHub
   repository instead), then `claude plugin install`. An earlier install, under
   `subagent@underling` or the pre-v0.4.0 `underling@underling`, is uninstalled
   first and its cached copy under `~/.claude/plugins/cache/underling/` deleted
   (`$CLAUDE_CONFIG_DIR` when set), so the installed copy always matches the
   source even when the version did not change; `claude plugin update` would keep
   the old copy. Its saved settings are carried over to the new install, except
   the API key, which Claude Code keeps masked: enter it again or pass `--api-key`.
   `--uninstall` removes both ids and their cached copies the same way.
3. **Plugin settings** — asks for every key of the [configuration](#configuration)
   table. Each question shows in brackets the value the plugin has saved, else the
   one in `~/.underling/config.json`, else `default <value>`, the one the server
   uses when the key is unset. Enter keeps it; `-` clears a saved value. After the
   API key it lists the endpoint's models to confirm the URL and model. Only what
   you typed is saved, in the plugin's own settings (`claude plugin configure`).
4. **Delegation rules** — offers to install `templates/CLAUDE_UNDERLING.md`, a
   stricter rule set than the skill (every code edit goes through `delegate`, with
   four named exceptions), into `~/.claude/CLAUDE.md`.

It ends with what was installed: version, scope, source, the plugin's skills,
agent, hook and MCP server as `claude plugin details` reports them, the settings
in effect and the rules file.

```bash
./install.sh --yes --base-url http://localhost:8000/v1 --model my-model   # no questions
./install.sh --project /path/to/repo      # rules into that repo's CLAUDE.md
./install.sh --no-rules                   # plugin and settings only
./install.sh --dry-run                    # print the changing commands, change nothing
./install.sh --uninstall                  # remove the plugin and the rules block
```

- In a terminal it asks; with `--yes`, or with piped input, it uses the flags and
  defaults. Every setting has a flag named after its key (`--max-iters 40`,
  `--review-on-finish false`; `-` clears it). Other flags: `--local`,
  `--scope user|project|local`, `--no-plugin`, `--target`, `--source`. `--help`
  lists them with the defaults.
- The rules block sits between `<!-- underling:begin -->` and
  `<!-- underling:end -->`; a rerun replaces it, and the previous file is saved as
  `<file>.bak`. A file that already holds an unmarked
  `Local LLM Delegation (underling)` section is left alone (exit code 2): remove
  that section or wrap it in the markers.
- Exit codes: 0 done, 1 a missing prerequisite, a bad option or a failed `claude`
  command, 2 a step refused to overwrite something it does not own.

### As a Claude Code plugin

```text
/plugin install subagent --marketplace dtbao-embedded-dev/underling
```

or, in two steps:

```text
/plugin marketplace add dtbao-embedded-dev/underling
/plugin install subagent@underling
```

Claude Code asks for the plugin settings, one per [configuration](#configuration)
key. Any field left blank falls back to `~/.underling/config.json`, then to the
built-in default. Run `/subagent:status` to check the connection.

After an update, or a rebuild of `dist/index.js`, the new server code runs only once
the MCP server restarts: restart Claude Code, or run `/mcp`, pick
`plugin:subagent:local` and choose **Reconnect**. `/reload-plugins` rereads the
skills, the commands and the manifest but keeps the running server. `/subagent:status`
lists every configuration key, so a key missing from its output means the old
server is still running.

> **Upgrading from v0.3.x or older.** The plugin was named `underling`, and
> Claude Code showed its tools as "Plugin Underling Underling". It is now
> `subagent` with the MCP server `local`, shown as "Plugin Subagent Local", so
> tool ids are `mcp__plugin_subagent_local__*` and commands are `/subagent:*`.
> The installer removes the old plugin for you; by hand, run
> `claude plugin uninstall underling@underling`, then install `subagent@underling`
> and enter its settings again. Update any permission allowlist or CLAUDE.md
> rule that names the old tool ids.

The plugin adds:

| Part | Name | What it does |
|------|------|--------------|
| MCP tools | `delegate`, `outcome`, `status` | Run a delegation; report its review; show configuration, endpoint health and the usage log |
| Skill | `underling` | Tells Claude when to delegate and how to write a self-contained task |
| Commands | `/subagent:delegate <task>`, `/subagent:status` | Delegate on demand; check the setup |
| Agent | `dispatcher` | Splits bulk work into parallel delegations and checks the results |
| Progress | MCP `notifications/progress` | Every 30 s while a delegation runs: iteration, elapsed time, current tool call, files written, tokens |
| Hook | `UserPromptSubmit` | Adds a one-line reminder only when a prompt asks for the local model or describes bulk mechanical work |

### As a plain MCP server

```bash
git clone https://github.com/dtbao-embedded-dev/underling.git
claude mcp add underling -e UNDERLING_BASE_URL=http://localhost:8000/v1 \
  -e UNDERLING_MODEL=<model> -- node /absolute/path/to/underling/dist/index.js
```

## Usage

Ask in plain language — "delegate adding a license header to every file in src to
the local model" — or call the command directly:

```text
/subagent:delegate add an exported subtract(a, b) next to add() in src/calc.ts and a test; run npm test
```

The `delegate` tool's arguments:

| Argument | Required | Meaning |
|----------|----------|---------|
| `task` | yes | One complete instruction with acceptance criteria; the subagent cannot see the conversation |
| `working_dir` | no | Absolute path; every file and shell operation is confined to it. Default: the server's working directory |
| `task_key` | no | Omit on the first attempt; pass the returned key on a retry so failures are counted per task |
| `read_only` | no | `true` removes write, edit and shell |
| `profile` | no | A named profile from the config file |
| `model`, `temperature`, `max_iters` | no | Overrides for this call |

A delegation ends when the model calls `finish` (`finished`), answers twice
without calling a tool (`answered`), reaches `max_iters`, or exceeds
`task_timeout`. A backend failure returns an error result instead.

`finish` carries two fields, shown in the result as `answer:` and `summary:`: the
content the task asked for (a list, a table, findings) and a note on what was done
and verified. A read-only task that finishes with an empty answer is sent back
once to fill it in. With `review_on_finish` on (the default), the first `finish` is
also sent back with the task, the files written and `git diff --stat`, so the model
checks its claim against the work before it calls `finish` again.

### Usage log and escalation

Every delegation appends a line to the usage log (`~/.underling/usage.jsonl` by
default): the working directory, the task key, the attempt number, the status, the
tokens the local model read and wrote, and an estimate of the tokens of the task
text. `status` sums it per working directory; *net saved* is local output minus the
task text, a rough measure of the output the calling model did not have to write
(local output also counts tool-call JSON, so it runs high).

After reviewing a delegation, the caller reports it with the `outcome` tool
(`task_key`, `working_dir`, `verdict` `pass` or `fail`, optional `note`). An
attempt also counts as failed when it stops at `max_iters` or `task_timeout`, or
when the same `task_key` is delegated again before it was judged; a backend error
does not count. When a task reaches `max_failures` failures, an `escalated` line is
logged, the result tells the caller to write the change itself, and further
delegations of that key are refused. Counts live in the server process and restart
with it; the log file keeps the history.

## Configuration

Precedence, lowest to highest: built-in default → config file → `UNDERLING_*`
environment (which is where the plugin settings land) → selected profile →
per-call arguments.

The config file is the JSON file named by `UNDERLING_CONFIG`, else
`~/.underling/config.json`:

```json
{
  "base_url": "http://localhost:8000/v1",
  "model": "my-coder-model",
  "max_parallel": 8,
  "profiles": {
    "fast": { "model": "my-small-model", "temperature": 0.4 }
  }
}
```

| Key (file) | Environment | Default | Meaning |
|------------|-------------|---------|---------|
| `base_url` | `UNDERLING_BASE_URL` | `http://localhost:11434/v1` | OpenAI-compatible endpoint |
| `model` | `UNDERLING_MODEL` | — (required) | Model name on that endpoint |
| `api_key` | `UNDERLING_API_KEY` | — | Bearer key, if the server needs one |
| `context_tokens` | `UNDERLING_CONTEXT_TOKENS` | from server, else 32768 | Context window the conversation must fit |
| `max_output_tokens` | `UNDERLING_MAX_OUTPUT_TOKENS` | 4096 | `max_tokens` per model call |
| `temperature` | `UNDERLING_TEMPERATURE` | 0.2 | Sampling temperature |
| `max_parallel` | `UNDERLING_MAX_PARALLEL` | 4 | Delegations sent to the server at once; the rest queue |
| `max_iters` | `UNDERLING_MAX_ITERS` | 30 | Model/tool round trips per delegation |
| `request_timeout` | `UNDERLING_REQUEST_TIMEOUT` | 300 | Seconds per model call |
| `retries` | `UNDERLING_RETRIES` | 2 | Retries on network errors, 429 and 5xx |
| `task_timeout` | `UNDERLING_TASK_TIMEOUT` | 1800 | Seconds per delegation |
| `allow_shell` | `UNDERLING_ALLOW_SHELL` | `true` | `false` removes the `shell` tool |
| `review_on_finish` | `UNDERLING_REVIEW_ON_FINISH` | `true` | Send the first `finish` back with the task and the changes for a self-check; `false` saves that round trip |
| `shell_path` | `UNDERLING_SHELL_PATH` | Git Bash on Windows, else bash | Shell for the `shell` tool (`cmd` and PowerShell also work) |
| `shell_timeout` | `UNDERLING_SHELL_TIMEOUT` | 120 | Seconds per shell command |
| `tool_result_cap` | `UNDERLING_TOOL_RESULT_CAP` | 12000 | Characters of a tool result fed back to the model |
| `extra_body` | `UNDERLING_EXTRA_BODY` (JSON) | `{}` | Fields merged into every request, e.g. `{"top_k": 20}` |
| `log_file` | `UNDERLING_LOG_FILE` | — | Also append diagnostics here (they always go to stderr) |
| `usage_log` | `UNDERLING_USAGE_LOG` | `~/.underling/usage.jsonl` | JSONL usage log of delegations, outcomes and escalations; `off` disables it |
| `max_failures` | `UNDERLING_MAX_FAILURES` | 3 | Failed attempts on one task before it is escalated back to the caller |
| `profile` | `UNDERLING_PROFILE` | — | Profile applied when a call names none |
| `profiles` | — | `{}` | Named presets of `base_url`, `model`, `api_key`, `context_tokens`, `max_output_tokens`, `temperature`, `extra_body` |

**Context window.** The window is a server setting; the client cannot enlarge it.
`context_tokens` tells underling how much history to keep: when a delegation grows
past it, old tool output is elided first, then old turns are dropped. Left unset,
underling reads the size from the server's `/models` listing when it reports one
(vLLM does).

**Parallelism.** Set `max_parallel` to what the server actually serves in parallel
(vLLM batch size, Ollama `OLLAMA_NUM_PARALLEL`). One delegation is sequential;
throughput comes from several delegations at once.

## Safety

- **Path confinement.** Paths resolve through symlinks and junctions; anything whose
  real location is outside `working_dir` is refused.
- **The shell is gated, not jailed.** Commands run with `working_dir` as the current
  directory and a timeout, but can still reach the network or files the user can.
  Use `read_only: true` or `allow_shell: false` for untrusted tasks.
- **The change report is read-only.** underling never stages or commits.

## Build from source

```bash
npm ci
npm run typecheck
npm test
npm run build      # rewrites dist/index.js; commit it — the plugin runs the bundle
```

A plugin installed from this folder picks up the new bundle only after its MCP
server restarts (`/mcp` → `plugin:subagent:local` → **Reconnect**);
`/reload-plugins` is not enough.

The CI workflow is the authoritative build recipe, and fails when the committed
`dist/` does not match the sources.

## Project structure

```text
.claude-plugin/   plugin manifest (also registers the bundled MCP server) and marketplace
skills/           underling (when to delegate), delegate and status commands
agents/           dispatcher subagent
hooks/            UserPromptSubmit reminder
templates/        CLAUDE_UNDERLING.md delegation rules for a CLAUDE.md
install.sh/.bat   installer entry points (scripts/install.mjs, scripts/install/)
src/
  index.ts        entry: config, tool registration, stdio
  mcp/            one module per MCP tool
  attempts.ts     attempt and failure counts per task
  ledger.ts       usage log (JSONL) and its summary
  escalation.ts   handing a failing task back to the caller
  agent.ts        the delegation loop
  tools/          one module per subagent tool
  config.ts       layered configuration
  llm.ts          OpenAI-compatible client
  sandbox.ts      path confinement
dist/index.js     committed bundle the plugin runs
docs/             changelog, release script, memory bank
```

## Contributing

1. Branch from `developing` as `feat/<name>` or `fix/<name>`; `main` holds released
   code only.
2. Commit with [Conventional Commits](https://www.conventionalcommits.org/) and note
   the change in [`docs/CHANGELOG/Unreleased.md`](docs/CHANGELOG/Unreleased.md).
3. Make sure the checks above pass, then open a pull request against `developing`.

Releases follow [Semantic Versioning](https://semver.org/) and are cut with
`python docs/scripts/tool-release.py vX.Y.Z`; each one has its notes in
[`docs/CHANGELOG/`](docs/CHANGELOG/). [CLAUDE.md](CLAUDE.md) holds the full rules.

## License

[PolyForm-Noncommercial-1.0.0](LICENSE) © 2026 dtbao
