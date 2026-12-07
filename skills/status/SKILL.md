---
description: Show underling's configuration and whether the local LLM endpoint is reachable
disable-model-invocation: true
---

Call underling's `status` MCP tool and show its output. If the endpoint is
unreachable or no model is configured, explain how to fix it: the plugin settings
(`/plugin` → underling → configure), `UNDERLING_*` environment variables, or
`~/.underling/config.json`.
