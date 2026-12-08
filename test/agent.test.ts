import { beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runDelegation, type AgentDeps, type AgentProgress } from "../src/agent.js";
import { DEFAULTS, type Config } from "../src/config.js";
import { BackendError, type ChatRequest, type ChatResult, type ToolCall } from "../src/llm.js";

let root: string;
// Review is off here so one finish ends a script; the review tests turn it on.
const cfg: Config = { ...DEFAULTS, model: "fake-model", contextTokens: 32768, allowShell: false, reviewOnFinish: false };

const call = (id: string, name: string, args: unknown): ToolCall =>
  ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const reply = (content: string | null, calls?: ToolCall[]): ChatResult =>
  ({ message: { role: "assistant", content, ...(calls ? { tool_calls: calls } : {}) }, finishReason: "stop", usage: undefined });

/** A model that plays back a fixed script and records what it was sent. */
function scripted(steps: ChatResult[]): AgentDeps & { seen: ChatRequest[] } {
  const seen: ChatRequest[] = [];
  return {
    seen,
    chat: async (_ep, req) => {
      seen.push(structuredClone(req));
      const next = steps.shift();
      if (!next) throw new Error("script exhausted");
      return next;
    },
  };
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "underling-agent-")));
  writeFileSync(join(root, "readme.txt"), "hello");
  execFileSync("git", ["init", "-q"], { cwd: root });
  execFileSync("git", ["add", "."], { cwd: root });
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"], { cwd: root });
});

describe("runDelegation", () => {
  it("runs tools until finish and reports files and git changes", async () => {
    const deps = scripted([
      reply(null, [call("1", "list_dir", {})]),
      reply(null, [call("2", "write_file", { path: "out.txt", content: "done" })]),
      reply(null, [call("3", "finish", { summary: "created out.txt" })]),
    ]);
    const r = await runDelegation(cfg, { task: "create out.txt", workingDir: root, readOnly: false }, deps);
    expect(r.status).toBe("finished");
    expect(r.iterations).toBe(3);
    expect(r.summary).toBe("created out.txt");
    expect(r.touched).toEqual(["out.txt"]);
    expect(r.changes).toContain("out.txt");
    expect(readFileSync(join(root, "out.txt"), "utf8")).toBe("done");
    // The tool result went back to the model, paired with its call id.
    const second = deps.seen[1]!.messages.at(-1)!;
    expect(second).toMatchObject({ role: "tool", tool_call_id: "1" });
    expect(second.content).toContain("readme.txt");
  });

  it("returns the finish answer apart from the summary", async () => {
    const deps = scripted([reply(null, [call("1", "finish", { answer: "| a | b |", summary: "read 2 files" })])]);
    const r = await runDelegation(cfg, { task: "t", workingDir: root, readOnly: true }, deps);
    expect(r.status).toBe("finished");
    expect(r.answer).toBe("| a | b |");
    expect(r.summary).toBe("read 2 files");
  });

  it("returns only the answer argument, not text written beside the finish call", async () => {
    // The model often restates its answer as text too; merging the two repeated it.
    const deps = scripted([
      reply("Checked the totals.\n| a | b |", [call("1", "finish", { answer: "| a | b |\n| c | d |", summary: "ok" })]),
    ]);
    const r = await runDelegation(cfg, { task: "t", workingDir: root, readOnly: true }, deps);
    expect(r.status).toBe("finished");
    expect(r.answer).toBe("| a | b |\n| c | d |");
    expect(r.summary).toBe("ok");
  });

  it("does not take text beside the finish call as a missing answer", async () => {
    const deps = scripted([
      reply("| a | b |", [call("1", "finish", { summary: "table above" })]),
      reply(null, [call("2", "finish", { answer: "| a | b |", summary: "table" })]),
    ]);
    const r = await runDelegation(cfg, { task: "t", workingDir: root, readOnly: true }, deps);
    expect(r.iterations).toBe(2);
    expect(deps.seen[1]!.messages.at(-1)!.content).toContain("answer is empty");
    expect(r.answer).toBe("| a | b |");
  });

  it("sends a read-only finish with an empty answer back once", async () => {
    const deps = scripted([
      reply("  \n", [call("1", "finish", { summary: "produced the table" })]),
      reply(null, [call("2", "finish", { answer: "| a |", summary: "produced the table" })]),
    ]);
    const r = await runDelegation(cfg, { task: "t", workingDir: root, readOnly: true }, deps);
    expect(r.status).toBe("finished");
    expect(r.iterations).toBe(2);
    expect(r.answer).toBe("| a |");
    const pushedBack = deps.seen[1]!.messages.at(-1)!;
    expect(pushedBack).toMatchObject({ role: "tool", tool_call_id: "1" });
    expect(pushedBack.content).toContain("answer is empty");
  });

  it("accepts a second empty answer rather than looping", async () => {
    const deps = scripted([
      reply(null, [call("1", "finish", { summary: "nothing found" })]),
      reply(null, [call("2", "finish", { summary: "nothing found" })]),
    ]);
    const r = await runDelegation(cfg, { task: "t", workingDir: root, readOnly: true }, deps);
    expect(r.status).toBe("finished");
    expect(r.answer).toBe("");
    expect(r.summary).toBe("nothing found");
  });

  it("reviews the first finish against the task and the changes", async () => {
    const deps = scripted([
      reply(null, [call("1", "write_file", { path: "out.txt", content: "done" })]),
      reply(null, [call("2", "finish", { summary: "first claim" })]),
      reply(null, [call("3", "finish", { summary: "checked" })]),
    ]);
    const r = await runDelegation(
      { ...cfg, reviewOnFinish: true }, { task: "create out.txt", workingDir: root, readOnly: false }, deps);
    expect(r.status).toBe("finished");
    expect(r.iterations).toBe(3);
    expect(r.summary).toBe("checked");
    const review = deps.seen[2]!.messages.at(-1)!;
    expect(review).toMatchObject({ role: "tool", tool_call_id: "2" });
    expect(review.content).toContain("create out.txt");
    expect(review.content).toContain("Files you wrote: out.txt");
  });

  it("tells the reviewing model when nothing changed", async () => {
    const deps = scripted([
      reply(null, [call("1", "finish", { summary: "done" })]),
      reply(null, [call("2", "finish", { summary: "done" })]),
    ]);
    await runDelegation({ ...cfg, reviewOnFinish: true }, { task: "t", workingDir: root, readOnly: false }, deps);
    const review = deps.seen[1]!.messages.at(-1)!.content;
    expect(review).toContain("Files you wrote: none");
    expect(review).toContain("Changes in the working tree: none");
  });

  it("skips the review when no iteration is left", async () => {
    const deps = scripted([reply(null, [call("1", "finish", { summary: "done" })])]);
    const r = await runDelegation(
      { ...cfg, reviewOnFinish: true, maxIters: 1 }, { task: "t", workingDir: root, readOnly: false }, deps);
    expect(r.status).toBe("finished");
    expect(r.summary).toBe("done");
  });

  it("reports progress before each model call and tool run", async () => {
    const deps = scripted([
      reply(null, [call("1", "read_file", { path: "readme.txt" })]),
      reply(null, [call("2", "finish", { answer: "hello", summary: "read it" })]),
    ]);
    const seen: AgentProgress[] = [];
    await runDelegation(cfg, { task: "t", workingDir: root, readOnly: true }, deps, (p) => seen.push(p));
    expect(seen.map((p) => [p.iteration, p.activity])).toEqual([
      [1, "waiting for the model"],
      [1, "read_file readme.txt"],
      [2, "waiting for the model"],
    ]);
    expect(seen[0]!.maxIters).toBe(cfg.maxIters);
  });

  it("sends only read tools in read-only mode and refuses a write", async () => {
    const deps = scripted([
      reply(null, [call("1", "write_file", { path: "x.txt", content: "x" })]),
      reply(null, [call("2", "finish", { answer: "nothing written", summary: "could not write" })]),
    ]);
    const r = await runDelegation(cfg, { task: "t", workingDir: root, readOnly: true }, deps);
    expect(deps.seen[0]!.tools.map((t) => t.function.name).sort()).toEqual(["finish", "grep", "list_dir", "read_file"]);
    expect(existsSync(join(root, "x.txt"))).toBe(false);
    expect(r.status).toBe("finished");
  });

  it("nudges once when the model answers without a tool, then stops", async () => {
    const deps = scripted([reply("I will look around."), reply("All good, nothing to change.")]);
    const r = await runDelegation(cfg, { task: "t", workingDir: root, readOnly: false }, deps);
    expect(r.status).toBe("answered");
    expect(r.summary).toBe("All good, nothing to change.");
    expect(deps.seen[1]!.messages.at(-1)).toMatchObject({ role: "user" });
  });

  it("answers malformed tool arguments with an error the model can fix", async () => {
    const bad: ToolCall = { id: "1", type: "function", function: { name: "read_file", arguments: "{oops" } };
    const deps = scripted([reply(null, [bad]), reply(null, [call("2", "finish", { summary: "ok" })])]);
    await runDelegation(cfg, { task: "t", workingDir: root, readOnly: false }, deps);
    expect(deps.seen[1]!.messages.at(-1)!.content).toMatch(/not valid JSON/);
  });

  it("stops at max_iters", async () => {
    const loop = Array.from({ length: 5 }, (_, i) => reply(null, [call(String(i), "list_dir", {})]));
    const r = await runDelegation({ ...cfg, maxIters: 3 }, { task: "t", workingDir: root, readOnly: false }, scripted(loop));
    expect(r.status).toBe("max_iters");
    expect(r.iterations).toBe(3);
  });

  it("stops at the task timeout", async () => {
    const deps: AgentDeps = {
      chat: (_ep, _req, signal) => new Promise((_res, rej) => signal?.addEventListener("abort", () => rej(signal.reason))),
    };
    const started = Date.now();
    const r = await runDelegation({ ...cfg, taskTimeoutSec: 1 }, { task: "t", workingDir: root, readOnly: false }, deps);
    expect(r.status).toBe("timeout");
    expect(Date.now() - started).toBeLessThan(4000);
  });

  it("reports a backend failure as an error result", async () => {
    const deps: AgentDeps = { chat: async () => { throw new BackendError("cannot reach http://x: ECONNREFUSED", true); } };
    const r = await runDelegation(cfg, { task: "t", workingDir: root, readOnly: false }, deps);
    expect(r.status).toBe("error");
    expect(r.error).toMatch(/ECONNREFUSED/);
  });

  it("adds up the tokens the server reports and estimates the calls it does not", async () => {
    const withUsage = (r: ChatResult, prompt: number, completion: number): ChatResult =>
      ({ ...r, usage: { prompt_tokens: prompt, completion_tokens: completion } });
    const reported = await runDelegation(cfg, { task: "t", workingDir: root, readOnly: true }, scripted([
      withUsage(reply(null, [call("1", "list_dir", {})]), 100, 20),
      withUsage(reply(null, [call("2", "finish", { summary: "ok" })]), 150, 30),
    ]));
    expect(reported.usage).toEqual({ input: 250, output: 50, estimated: false });

    const unreported = await runDelegation(cfg, { task: "t", workingDir: root, readOnly: true }, scripted([
      reply(null, [call("1", "finish", { summary: "ok" })]),
    ]));
    expect(unreported.usage.estimated).toBe(true);
    expect(unreported.usage.output).toBeGreaterThan(0);
    expect(unreported.usage.input).toBeGreaterThan(0);
  });

  it("refuses to start without a model", async () => {
    const r = await runDelegation({ ...cfg, model: undefined }, { task: "t", workingDir: root, readOnly: false }, scripted([]));
    expect(r.status).toBe("error");
    expect(r.error).toMatch(/model/);
  });

  it("refuses a working_dir that does not exist", async () => {
    const r = await runDelegation(cfg, { task: "t", workingDir: join(root, "nope"), readOnly: false }, scripted([]));
    expect(r.status).toBe("error");
    expect(r.error).toMatch(/working_dir/);
  });
});
