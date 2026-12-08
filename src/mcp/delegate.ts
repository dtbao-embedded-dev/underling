/**
 * The `delegate` MCP tool: validates the call, waits for a slot in the gate,
 * runs one delegation, records it in the usage ledger and formats its result
 * for the calling assistant.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { RequestHandlerExtra } from "@modelcontextprotocol/sdk/shared/protocol.js";
import type { ServerNotification, ServerRequest } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { runDelegation, type AgentDeps, type AgentProgress, type DelegationResult } from "../agent.js";
import type { Attempts, TaskState } from "../attempts.js";
import { ConfigError, applyCall, type Config } from "../config.js";
import type { Gate } from "../gate.js";
import { appendRecord, briefTokens } from "../ledger.js";
import { log } from "../log.js";
import { escalationNotice, recordEscalation } from "../escalation.js";
import { PROGRESS_INTERVAL_MS, formatProgress, startHeartbeat } from "../progress.js";

type Extra = RequestHandlerExtra<ServerRequest, ServerNotification>;

export const delegateSchema = {
  task: z.string().min(1).describe(
    "One complete, self-contained instruction with acceptance criteria. The subagent cannot see this conversation, so include file names, constraints and how to verify."),
  working_dir: z.string().optional().describe(
    "Absolute path of the directory the subagent works in; every file and shell operation is confined to it. Defaults to the server's current directory."),
  task_key: z.string().min(1).max(80).optional().describe(
    "Key of the task this call attempts. Omit on the first attempt to get a new key; pass the returned key again on a retry and to `outcome`, so failures are counted per task."),
  read_only: z.boolean().optional().describe("true: inspect only — no writes, edits or shell."),
  profile: z.string().optional().describe("Named profile from the underling config (model and sampling preset)."),
  model: z.string().optional().describe("Override the model for this call."),
  temperature: z.number().min(0).max(2).optional().describe("Sampling temperature for this call; 0 for deterministic output."),
  max_iters: z.number().int().positive().max(200).optional().describe("Max model/tool round trips for this call."),
};

export type TaskInfo = { key: string; state: TaskState; limit: number; escalated: boolean };

export function formatResult(r: DelegationResult, cfg: Config, task?: TaskInfo): string {
  const head = r.status === "error"
    ? `underling: failed — ${r.error}`
    : `underling: ${r.status} after ${r.iterations} iteration(s) — ${r.model} @ ${cfg.baseUrl}`;
  const parts = [head];
  if (r.touched.length) parts.push(`files written: ${r.touched.join(", ")}`);
  if (r.changes) parts.push(`git changes:\n${r.changes}`);
  if (r.answer) parts.push(`answer:\n${r.answer}`);
  if (r.summary) parts.push(`summary:\n${r.summary}`);
  if (r.status !== "error") {
    const est = r.usage.estimated ? " (estimated)" : "";
    parts.push(`local tokens: ${r.usage.output} out, ${r.usage.input} in${est}`);
  }
  if (task) {
    parts.push(`task_key: ${task.key} — attempt ${task.state.attempts}, ${task.state.failures}/${task.limit} failure(s)`);
    if (task.state.escalated) parts.push(escalationNotice(task.key, task.limit));
    else if (r.status !== "error") parts.push(`Review the changes, then call outcome with task_key "${task.key}" and verdict pass or fail.`);
  }
  if (r.status !== "error" && !task?.state.escalated) {
    parts.push("Review the changes before relying on them: the subagent runs on a local model.");
  }
  return parts.join("\n\n");
}

/**
 * Sends read() as an MCP progress notification every intervalMs, when the
 * client asked for progress (sent a progressToken). Returns the stop function.
 */
export function startProgress(extra: Extra, read: () => string, intervalMs = PROGRESS_INTERVAL_MS): () => void {
  const token = extra._meta?.progressToken;
  if (token === undefined) return () => {};
  return startHeartbeat(read, (message, tick) => extra.sendNotification({
    method: "notifications/progress",
    params: { progressToken: token, progress: tick, message },
  }), intervalMs);
}

export function registerDelegate(
  server: McpServer, cfg: Config, gate: Gate, attempts: Attempts, deps?: AgentDeps,
): void {
  server.registerTool(
    "delegate",
    {
      description:
        "Hand a self-contained coding task to a local LLM subagent that reads, edits and runs commands inside working_dir, then returns a summary and the git changes. Use for mechanical or bulk work: searches, boilerplate, repetitive edits, test scaffolding. Several calls may run in parallel; give each its own working_dir or non-overlapping files. Pass the returned task_key on a retry; after max_failures failed attempts the task is handed back to you.",
      inputSchema: delegateSchema,
    },
    async (args, extra) => {
      let callCfg: Config;
      try {
        callCfg = applyCall(cfg, {
          profile: args.profile, model: args.model, temperature: args.temperature, maxIters: args.max_iters,
        });
      } catch (e) {
        const msg = e instanceof ConfigError ? e.message : String(e);
        return { content: [{ type: "text", text: `underling: ${msg}` }], isError: true };
      }
      const workingDir = args.working_dir ?? process.cwd();
      const key = args.task_key ?? attempts.newKey();
      const before = attempts.get(workingDir, key);
      if (before?.escalated) {
        return { content: [{ type: "text", text: escalationNotice(key, cfg.maxFailures) }], isError: true };
      }

      const input = { task: args.task, workingDir, readOnly: args.read_only ?? false };
      const started = Date.now();
      const begun = attempts.start(workingDir, key);
      if (begun.escalated) recordEscalation(cfg, workingDir, key, begun.state);
      if (begun.state.escalated) {
        return { content: [{ type: "text", text: escalationNotice(key, cfg.maxFailures) }], isError: true };
      }
      let latest: AgentProgress | undefined;
      const stopProgress = startProgress(extra, () => formatProgress(latest, (Date.now() - started) / 1000));
      let result: DelegationResult;
      try {
        result = await gate.run(() => runDelegation(callCfg, input, deps, (p) => { latest = p; }));
      } finally {
        stopProgress();
      }
      const ended = attempts.end(workingDir, key, result.status);
      const durationS = (Date.now() - started) / 1000;

      appendRecord(cfg.usageLog, {
        kind: "delegation",
        ts: new Date().toISOString(),
        working_dir: workingDir,
        task_key: key,
        attempt: begun.state.attempts,
        status: result.status,
        iterations: result.iterations,
        model: result.model,
        local_output_tokens: result.usage.output,
        local_input_tokens: result.usage.input,
        usage_estimated: result.usage.estimated,
        brief_tokens: briefTokens(args.task),
        duration_s: Math.round(durationS * 10) / 10,
      });
      if (ended.escalated) recordEscalation(cfg, workingDir, key, ended.state);
      log("info", `delegate ${result.status} in ${durationS.toFixed(1)}s, ${result.iterations} iteration(s), task ${key}`);

      const task: TaskInfo = { key, state: ended.state, limit: cfg.maxFailures, escalated: ended.escalated };
      return { content: [{ type: "text", text: formatResult(result, callCfg, task) }], isError: result.status === "error" };
    },
  );
}
