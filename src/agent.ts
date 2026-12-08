/**
 * One delegation: a tool-calling loop on the local model that ends when the
 * model calls `finish` (its first call is sent back for review unless
 * review_on_finish is off), answers twice without a tool, hits max_iters, or
 * runs out of time. Transport-free, so it is tested without an MCP server.
 */
import type { Config } from "./config.js";
import { estimateTokens, trimToBudget } from "./context.js";
import { contextWindow, endpointOf } from "./context-window.js";
import { gitChangeReport } from "./git-report.js";
import { chat as realChat, type ChatMessage, type ToolSpec } from "./llm.js";
import { log } from "./log.js";
import { describeCall } from "./progress.js";
import { SandboxError, openSandbox, type Sandbox } from "./sandbox.js";
import { resolveShell } from "./shell.js";
import { runTool, toolsFor, type ToolContext } from "./tools/index.js";

export type DelegateInput = { task: string; workingDir: string; readOnly: boolean };

export type AgentDeps = {
  chat: typeof realChat;
  contextWindow?: typeof contextWindow;
};

export type DelegationStatus = "finished" | "answered" | "max_iters" | "timeout" | "error";

/** Tokens the local model read and wrote; `estimated` when the server reported none. */
export type LocalUsage = { input: number; output: number; estimated: boolean };

/** What the subagent is doing now, reported before each model call and tool run. */
export type AgentProgress = { iteration: number; maxIters: number; activity: string; touched: number; outputTokens: number };

export type DelegationResult = {
  status: DelegationStatus;
  /** The content the task asked for (a list, a table, findings); empty for a pure change. */
  answer: string;
  summary: string;
  iterations: number;
  touched: string[];
  changes: string;
  error?: string;
  model?: string;
  usage: LocalUsage;
};

const SYSTEM_PROMPT = `You are a coding subagent. Another AI assistant handed you one task.
Complete it yourself with the tools provided; nobody will answer questions.

How to work:
- Look before you change anything: list_dir, read_file and grep.
- Make the smallest change that satisfies the task. Keep the existing style.
- Verify when the task says how (run the test, build or command it names).
- Remove anything your verification created that the task did not ask for
  (caches such as __pycache__, build output, temporary files).
- All paths are relative to the working directory; you cannot leave it.
- When done, or when you cannot go further, call finish. The caller receives only
  its arguments. answer: the full content the task asks for (a list, a table,
  findings), never a note that you produced it; leave it empty for a pure change.
  summary: what you changed, how you verified it, and anything left undone.`;

const NUDGE = "Use a tool to continue the task, or call finish if it is done; put the full result the task asks for in its answer.";

const EMPTY_ANSWER = "ERROR: answer is empty. This is a read-only task, so the caller needs its result: " +
  "put the full content the task asks for in answer (not a note that you produced it), then call finish again.";

function parseArgs(raw: string): Record<string, unknown> | string {
  try {
    const v: unknown = JSON.parse(raw || "{}");
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
    return "ERROR: tool arguments must be a JSON object";
  } catch {
    return "ERROR: tool arguments are not valid JSON; send a JSON object matching the tool's parameters";
  }
}

const TRACE_CAP = 2000;

/**
 * Text the model writes beside its finish call is reasoning, not the result:
 * it goes to the log for diagnosis and never into the answer, where it would
 * repeat or replace what the arguments say.
 */
function logFinishText(content: string | null | undefined): void {
  const text = content?.trim();
  if (!text) return;
  const shown = text.length > TRACE_CAP ? `${text.slice(0, TRACE_CAP)}...[${text.length - TRACE_CAP} more characters]` : text;
  log("info", `text beside finish (not returned): ${shown}`);
}

/**
 * Sent back instead of accepting the first finish: the task and what actually
 * changed, so the model compares its claim with the work before finishing.
 */
function reviewPrompt(task: string, readOnly: boolean, touched: string[], changes: string): string {
  const lines = ["Not finished yet: check your work against the task before calling finish again.", "", "Task:", task, ""];
  if (readOnly) {
    lines.push("Does answer hold the full result the task asks for: every item, in the requested format, not a note that you produced it?");
  } else {
    lines.push(`Files you wrote: ${touched.length ? touched.join(", ") : "none"}`);
    lines.push(changes ? `Changes in the working tree:\n${changes}` : "Changes in the working tree: none");
    lines.push("Is every part of the task done and verified, with nothing changed that the task did not ask for?");
  }
  lines.push("", "If yes, call finish again (you may correct answer and summary). If not, fix it first.");
  return lines.join("\n");
}

/** Add one model call to the running total, estimating whatever the server left out. */
function addUsage(
  total: LocalUsage,
  reported: { prompt_tokens?: number; completion_tokens?: number } | undefined,
  promptEstimate: number,
  replyEstimate: number,
): void {
  const input = reported?.prompt_tokens;
  const output = reported?.completion_tokens;
  if (input === undefined || output === undefined) total.estimated = true;
  total.input += input ?? promptEstimate;
  total.output += output ?? replyEstimate;
}

export async function runDelegation(
  cfg: Config,
  input: DelegateInput,
  deps: AgentDeps = { chat: realChat },
  onProgress?: (p: AgentProgress) => void,
): Promise<DelegationResult> {
  const usage: LocalUsage = { input: 0, output: 0, estimated: false };
  const base = { iterations: 0, touched: [] as string[], changes: "", model: cfg.model, usage };
  if (!cfg.model) {
    return { ...base, status: "error", answer: "", summary: "", error: "no model configured: set model in the plugin settings, UNDERLING_MODEL or ~/.underling/config.json" };
  }
  let sandbox: Sandbox;
  try {
    sandbox = openSandbox(input.workingDir);
  } catch (e) {
    return { ...base, status: "error", answer: "", summary: "", error: e instanceof SandboxError ? e.message : String(e) };
  }

  const shell = cfg.allowShell ? resolveShell(cfg.shellPath) : undefined;
  const tools = toolsFor({ readOnly: input.readOnly, shellAvailable: shell !== undefined });
  const specs: ToolSpec[] = tools.map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));
  const ctx: ToolContext = { sandbox, cap: cfg.toolResultCap, shell, shellTimeoutSec: cfg.shellTimeoutSec, touched: new Set() };

  const window = await (deps.contextWindow ?? contextWindow)(cfg);
  const maxTokens = Math.min(cfg.maxOutputTokens, Math.floor(window.tokens / 2));
  const toolTokens = Math.ceil(JSON.stringify(specs).length / 4);
  const budget = Math.max(1024, window.tokens - maxTokens - toolTokens);

  const mode = input.readOnly ? "read-only: you may inspect but not change anything" : "read-write";
  let messages: ChatMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: `Working directory: ${sandbox.root} (${mode})\n\nTask:\n${input.task}` },
  ];

  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(new Error("task timeout")), cfg.taskTimeoutSec * 1000);
  const endpoint = endpointOf(cfg);
  let ratio = 1;
  let nudged = false;
  let answerRequested = false;
  let reviewed = !cfg.reviewOnFinish;
  let iterations = 0;
  const report = (activity: string): void => {
    onProgress?.({ iteration: iterations, maxIters: cfg.maxIters, activity, touched: ctx.touched.size, outputTokens: usage.output });
  };

  const done = async (
    status: DelegationStatus, summary: string, extra: { answer?: string; error?: string } = {},
  ): Promise<DelegationResult> => {
    clearTimeout(timer);
    const changes = input.readOnly ? "" : await gitChangeReport(sandbox.root);
    const { answer = "", error } = extra;
    return { status, answer, summary, iterations, touched: [...ctx.touched].sort(), changes, model: cfg.model, usage, ...(error ? { error } : {}) };
  };

  try {
    while (iterations < cfg.maxIters) {
      iterations++;
      report("waiting for the model");
      const trimmed = trimToBudget(messages, budget, ratio);
      if (trimmed.elided) log("info", `context trimmed: ${trimmed.elided} message(s) elided`);
      messages = trimmed.messages;

      let result;
      try {
        result = await deps.chat(endpoint, {
          model: cfg.model, messages, tools: specs, temperature: cfg.temperature, maxTokens, extraBody: cfg.extraBody,
        }, timeout.signal);
      } catch (e) {
        if (timeout.signal.aborted) return await done("timeout", `stopped: the task exceeded task_timeout (${cfg.taskTimeoutSec}s)`);
        return await done("error", "", { error: (e as Error).message });
      }

      const prompt = result.usage?.prompt_tokens;
      if (prompt) ratio = Math.min(4, Math.max(0.5, prompt / (estimateTokens(messages) + toolTokens)));

      const { message } = result;
      addUsage(usage, result.usage, estimateTokens(messages) + toolTokens, estimateTokens([message]));
      messages.push(message);
      const calls = message.tool_calls ?? [];
      if (calls.length === 0) {
        if (!nudged) {
          nudged = true;
          messages.push({ role: "user", content: NUDGE });
          continue;
        }
        return await done("answered", message.content ?? "");
      }

      for (const c of calls) {
        const args = parseArgs(c.function.arguments);
        if (c.function.name === "finish" && typeof args !== "string") {
          logFinishText(message.content);
          const answer = typeof args.answer === "string" ? args.answer : "";
          const summary = typeof args.summary === "string" ? args.summary : "";
          // Each push-back costs a round trip, so none is sent once the budget is spent.
          const roomLeft = iterations < cfg.maxIters;
          if (roomLeft && input.readOnly && !answer && !answerRequested) {
            answerRequested = true;
            messages.push({ role: "tool", tool_call_id: c.id, content: EMPTY_ANSWER });
            continue;
          }
          if (roomLeft && !reviewed) {
            reviewed = true;
            report("reviewing its work before finishing");
            const changes = input.readOnly ? "" : await gitChangeReport(sandbox.root);
            messages.push({ role: "tool", tool_call_id: c.id, content: reviewPrompt(input.task, input.readOnly, [...ctx.touched].sort(), changes) });
            continue;
          }
          return await done("finished", summary, { answer });
        }
        report(describeCall(c.function.name, typeof args === "string" ? {} : args));
        const output = typeof args === "string" ? args : await runTool(c.function.name, args, ctx, { readOnly: input.readOnly });
        messages.push({ role: "tool", tool_call_id: c.id, content: output });
      }
      if (timeout.signal.aborted) return await done("timeout", `stopped: the task exceeded task_timeout (${cfg.taskTimeoutSec}s)`);
    }
    return await done("max_iters", `stopped: reached max_iters (${cfg.maxIters}) before the model called finish`);
  } finally {
    clearTimeout(timer);
  }
}
