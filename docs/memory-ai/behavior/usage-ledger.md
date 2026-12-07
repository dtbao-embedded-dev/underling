---
title: Usage ledger and escalation
category: behavior
purpose: How underling logs tokens moved onto the local model per working directory, counts failed attempts per task, and hands a task back after max_failures.
status: active
updated: 2026-12-07
source: src/ledger.ts, src/attempts.ts, src/escalation.ts, src/mcp/outcome.ts, src/mcp/delegate.ts, src/mcp/status.ts, src/agent.ts, test/ledger.test.ts, test/attempts.test.ts, test/mcp.test.ts
confidence: confirmed
verified_at: 2026-12-07
keywords: usage.jsonl, appendRecord, readRecords, summarize, formatSummary, briefTokens, createAttempts, task_key, outcome, verdict, escalated, max_failures, net_saved_tokens, LocalUsage
order: 2
---

# Usage ledger and escalation

> Every delegation appends a JSONL record; the caller grades each attempt with `outcome`; a task that fails `max_failures` times in one working directory is logged as escalated and refused from then on.

## Records (one JSON object per line, `usage_log` file)

| kind | Written when | Key fields |
|------|--------------|------------|
| `delegation` | every `delegate` call that ran | working_dir, task_key, attempt, status, iterations, model, local_output_tokens, local_input_tokens, usage_estimated, brief_tokens, duration_s |
| `outcome` | every `outcome` call | working_dir, task_key, verdict, failures, note? |
| `escalated` | once, when a task's failures reach the limit | working_dir, task_key, attempts, failures |

- Local tokens: `runDelegation` sums `usage.prompt_tokens`/`completion_tokens` over all
  model calls; a call without usage falls back to the chars/4 estimate and sets `estimated`.
- `brief_tokens` = task text length / 4 (the caller's own output to delegate).
- Writes never throw (a broken log only warns); malformed lines are skipped on read.
- `status` prints per working_dir: delegations, net saved = local output − briefs,
  escalated task keys. Net saved overstates: local output includes tool-call JSON, and
  the caller's review cost is not subtracted.

## Failure counting (`createAttempts(limit)`, per working_dir + task_key)

- `delegate` without `task_key` gets a new key (`t<n>-<time36>`); the result asks the
  caller to pass it on a retry and to `outcome`.
- An attempt fails when: it ends `max_iters` or `timeout`; the caller judges it `fail`;
  or the same key is delegated again before it was judged. A `fail` on an attempt
  already auto-failed is not counted twice.
- `error` (backend/setup) does not count and gives the attempt back.
- Reaching `limit` failures: one `escalated` record, a result telling the caller to
  write the change itself, and later `delegate` calls with that key return `isError`.
- `outcome` for a key unknown to this process returns `isError`.
- Counts are in memory: a server restart resets them; the file keeps history.

## Live evidence (2026-12-07)

Installed v0.2.0 against the user's vLLM server: a read-only delegation logged
544 output / 3986 input tokens (server-reported), brief 56; `outcome pass` was
recorded; `status` showed net saved ~488 for the repository's working_dir.

## See also

- [Delegate agent loop](delegate-agent-loop.md)
- [Configuration](../interface/configuration.md)
