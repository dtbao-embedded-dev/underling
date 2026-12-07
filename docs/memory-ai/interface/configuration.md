---
title: Configuration (planned)
category: interface
purpose: Planned configuration keys for the local-LLM backend, limits and concurrency.
status: draft
updated: 2026-12-07
source: conversation
confidence: inferred
keywords: UNDERLING_BASE_URL, UNDERLING_MODEL, context_tokens, max_parallel, profiles, extra_body, shell_path
order: 1
---

# Configuration (planned)

> Requested by the user: url, model, context, max parallel; the rest were proposed in the init session and are not yet confirmed.

Sources: environment variables prefixed `UNDERLING_`, plus a config file
(format not decided). Precedence not decided.

| Key | Meaning | Origin |
|-----|---------|--------|
| base_url | OpenAI-compatible endpoint (`/v1`) | user |
| model | Model name / routing key on that endpoint | user |
| context_tokens | Client-side budget for trimming history (see note) | user |
| max_parallel | Concurrent delegations in flight; tune to the server's parallel slots | user |
| api_key | Sent as bearer; local servers ignore it | proposed |
| profiles | Named presets (e.g. fast, coder) selecting model/params | proposed |
| max_output_tokens, temperature | Sampling limits | proposed |
| max_iters | Model-tool round trips per delegation | proposed |
| request_timeout, retries | Per HTTP call, with backoff | proposed |
| task_timeout | Wall-clock cap on one delegation | proposed |
| allow_shell, shell_path, shell_timeout | Shell tool gate; configurable shell for Windows | proposed |
| tool_result_cap | Max chars of a tool result fed back | proposed |
| extra_body | JSON merged into each request for server-specific fields | proposed |
| log_file | Where diagnostics go (stdout is the MCP channel) | proposed |
| health check | Probe the endpoint at startup | proposed |

Note: an OpenAI-compatible API cannot set the server's context size; that is
server-side. `context_tokens` only tells the client how much history to keep.

## See also

- [Delegate loop](../behavior/delegate-agent-loop.md)
