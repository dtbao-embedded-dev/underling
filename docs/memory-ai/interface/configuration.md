---
title: Configuration
category: interface
purpose: Configuration keys, their sources and precedence, and validation behaviour.
status: active
updated: 2026-12-07
source: src/config.ts, test/config.test.ts, .claude-plugin/plugin.json
confidence: confirmed
verified_at: 2026-12-07
keywords: UNDERLING_CONFIG, UNDERLING_BASE_URL, UNDERLING_MODEL, context_tokens, max_parallel, profiles, extra_body, shell_path, usage_log, max_failures, applyCall, resolveConfig, loadConfig
order: 1
---

# Configuration

> Layers, lowest to highest: `DEFAULTS` → JSON config file → `UNDERLING_*` env (plugin settings land here) → selected profile → per-call arguments.

## Sources

- File: path in `UNDERLING_CONFIG`, else `~/.underling/config.json` if it exists.
  snake_case keys; unknown keys are rejected. `profiles` maps names to presets of
  base_url, api_key, model, context_tokens, max_output_tokens, temperature, extra_body.
- Env: `UNDERLING_<KEY>`; numbers and booleans parsed, `UNDERLING_EXTRA_BODY` is JSON.
  Empty values and unsubstituted `${user_config.x}` placeholders count as unset.
- Profile: `applyCall` applies the call's `profile`, else the `profile` key / `UNDERLING_PROFILE`;
  unknown names are an error listing the known ones.
- Call: `model`, `temperature`, `max_iters` from the delegate arguments.

## Keys and defaults

| Key | Default |
|-----|---------|
| base_url | http://localhost:11434/v1 |
| model | none — delegate errors until set |
| api_key | none |
| context_tokens | none → server `/models` `max_model_len`/`context_length` → 32768 |
| max_output_tokens | 4096 (capped at half the window) |
| temperature | 0.2 |
| max_parallel | 4 |
| max_iters | 30 |
| request_timeout / retries | 300 s / 2 |
| task_timeout | 1800 s |
| allow_shell / shell_path / shell_timeout | true / auto / 120 s |
| tool_result_cap | 12000 chars |
| extra_body | {} |
| log_file | none (stderr always) |
| usage_log | `~/.underling/usage.jsonl`; `off` disables (resolved from `home`; `resolveConfig` without `home` leaves it off) |
| max_failures | 3 failed attempts per task before escalation |

See [usage ledger](../behavior/usage-ledger.md) for what the last two control.

Validation errors are `ConfigError` naming the snake_case key and the source
("environment", the file path, or "profiles.<name>").

The user's real backend values live only in `~/.underling/config.json` on their
machine, never in this public repository.
