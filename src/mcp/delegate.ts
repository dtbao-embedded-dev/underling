/**
 * The `delegate` MCP tool: validates the call, waits for a slot in the gate,
 * runs one delegation and formats its result for the calling assistant.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { runDelegation, type AgentDeps, type DelegationResult } from "../agent.js";
import { ConfigError, applyCall, type Config } from "../config.js";
import type { Gate } from "../gate.js";
import { log } from "../log.js";

export const delegateSchema = {
  task: z.string().min(1).describe(
    "One complete, self-contained instruction with acceptance criteria. The subagent cannot see this conversation, so include file names, constraints and how to verify."),
  working_dir: z.string().optional().describe(
    "Absolute path of the directory the subagent works in; every file and shell operation is confined to it. Defaults to the server's current directory."),
  read_only: z.boolean().optional().describe("true: inspect only — no writes, edits or shell."),
  profile: z.string().optional().describe("Named profile from the underling config (model and sampling preset)."),
  model: z.string().optional().describe("Override the model for this call."),
  temperature: z.number().min(0).max(2).optional().describe("Sampling temperature for this call; 0 for deterministic output."),
  max_iters: z.number().int().positive().max(200).optional().describe("Max model/tool round trips for this call."),
};

export function formatResult(r: DelegationResult, cfg: Config): string {
  const head = r.status === "error"
    ? `underling: failed — ${r.error}`
    : `underling: ${r.status} after ${r.iterations} iteration(s) — ${r.model} @ ${cfg.baseUrl}`;
  const parts = [head];
  if (r.touched.length) parts.push(`files written: ${r.touched.join(", ")}`);
  if (r.changes) parts.push(`git changes:\n${r.changes}`);
  if (r.summary) parts.push(`summary:\n${r.summary}`);
  if (r.status !== "error") parts.push("Review the changes before relying on them: the subagent runs on a local model.");
  return parts.join("\n\n");
}

export function registerDelegate(server: McpServer, cfg: Config, gate: Gate, deps?: AgentDeps): void {
  server.registerTool(
    "delegate",
    {
      description:
        "Hand a self-contained coding task to a local LLM subagent that reads, edits and runs commands inside working_dir, then returns a summary and the git changes. Use for mechanical or bulk work: searches, boilerplate, repetitive edits, test scaffolding. Several calls may run in parallel; give each its own working_dir or non-overlapping files.",
      inputSchema: delegateSchema,
    },
    async (args) => {
      let callCfg: Config;
      try {
        callCfg = applyCall(cfg, {
          profile: args.profile, model: args.model, temperature: args.temperature, maxIters: args.max_iters,
        });
      } catch (e) {
        const msg = e instanceof ConfigError ? e.message : String(e);
        return { content: [{ type: "text", text: `underling: ${msg}` }], isError: true };
      }
      const input = { task: args.task, workingDir: args.working_dir ?? process.cwd(), readOnly: args.read_only ?? false };
      const started = Date.now();
      const result = await gate.run(() => runDelegation(callCfg, input, deps));
      log("info", `delegate ${result.status} in ${((Date.now() - started) / 1000).toFixed(1)}s, ${result.iterations} iteration(s)`);
      return { content: [{ type: "text", text: formatResult(result, callCfg) }], isError: result.status === "error" };
    },
  );
}
