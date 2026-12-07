/**
 * The `outcome` MCP tool: the caller reports its review of a delegated task,
 * so failures are counted per task and an escalation is logged once a task has
 * failed max_failures times.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Attempts } from "../attempts.js";
import type { Config } from "../config.js";
import { appendRecord } from "../ledger.js";
import { escalationNotice, recordEscalation } from "../escalation.js";

export const outcomeSchema = {
  task_key: z.string().min(1).max(80).describe("The task_key a delegate result returned."),
  working_dir: z.string().optional().describe("The working_dir of that delegation. Defaults to the server's current directory."),
  verdict: z.enum(["pass", "fail"]).describe("pass: the change is correct and verified. fail: it is wrong or incomplete."),
  note: z.string().max(500).optional().describe("One line on what was wrong, for the log."),
};

export function registerOutcome(server: McpServer, cfg: Config, attempts: Attempts): void {
  server.registerTool(
    "outcome",
    {
      description:
        "Report your review of a delegated task: pass when its change is correct and verified, fail when it is not. Failures are counted per task_key; after max_failures the task is logged as escalated and you should write it yourself.",
      inputSchema: outcomeSchema,
    },
    async (args) => {
      const workingDir = args.working_dir ?? process.cwd();
      if (!attempts.get(workingDir, args.task_key)) {
        return {
          content: [{ type: "text", text: `underling: no delegation with task_key ${args.task_key} in ${workingDir} since the server started` }],
          isError: true,
        };
      }
      const change = attempts.judge(workingDir, args.task_key, args.verdict);
      appendRecord(cfg.usageLog, {
        kind: "outcome",
        ts: new Date().toISOString(),
        working_dir: workingDir,
        task_key: args.task_key,
        verdict: args.verdict,
        failures: change.state.failures,
        ...(args.note ? { note: args.note } : {}),
      });
      if (change.escalated) recordEscalation(cfg, workingDir, args.task_key, change.state);

      const s = change.state;
      const text = s.escalated
        ? escalationNotice(args.task_key, cfg.maxFailures)
        : args.verdict === "pass"
          ? `underling: task ${args.task_key} passed after ${s.attempts} attempt(s).`
          : `underling: task ${args.task_key} — ${s.failures}/${cfg.maxFailures} failure(s). Re-delegate with a sharper, narrower task and the same task_key.`;
      return { content: [{ type: "text", text }] };
    },
  );
}
