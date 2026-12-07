import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync, spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

let fake: Server;
let baseUrl: string;
let client: Client;
const home = realpathSync(mkdtempSync(join(tmpdir(), "underling-home-")));

function text(r: unknown): string {
  return (r as { content: Array<{ text: string }> }).content.map((c) => c.text).join("\n");
}

beforeAll(async () => {
  execFileSync(process.execPath, ["scripts/build.mjs"]);
  let turn = 0;
  fake = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (req.url?.endsWith("/models")) {
        res.end(JSON.stringify({ data: [{ id: "fake-model", max_model_len: 8192 }] }));
        return;
      }
      turn++;
      const msg = turn === 1
        ? { role: "assistant", content: null, tool_calls: [{ id: "a", type: "function", function: { name: "list_dir", arguments: "{}" } }] }
        : { role: "assistant", content: null, tool_calls: [{ id: "b", type: "function", function: { name: "finish", arguments: '{"summary":"looked around"}' } }] };
      res.end(JSON.stringify({ choices: [{ message: msg, finish_reason: "tool_calls" }] }));
    });
  });
  await new Promise<void>((r) => fake.listen(0, "127.0.0.1", r));
  baseUrl = `http://127.0.0.1:${(fake.address() as AddressInfo).port}/v1`;

  client = new Client({ name: "test", version: "0" });
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: ["dist/index.js"],
    env: {
      ...process.env,
      HOME: home,
      USERPROFILE: home,
      UNDERLING_BASE_URL: baseUrl,
      UNDERLING_MODEL: "fake-model",
      UNDERLING_API_KEY: "secret-key",
      UNDERLING_CONTEXT_TOKENS: "",
    } as Record<string, string>,
    stderr: "pipe",
  }));
});

afterAll(async () => {
  await client?.close();
  await new Promise<void>((r) => fake.close(() => r()));
});

describe("MCP server over stdio", () => {
  it("lists exactly delegate, outcome and status", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["delegate", "outcome", "status"]);
  });

  it("reports status with the key masked and the server's context length", async () => {
    const out = text(await client.callTool({ name: "status", arguments: {} }));
    expect(out).toContain("fake-model");
    expect(out).toContain("8192");
    expect(out).not.toContain("secret-key");
    expect(out).toMatch(/reachable/);
  });

  it("runs a delegation end to end", async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "underling-mcp-")));
    const r = await client.callTool({ name: "delegate", arguments: { task: "look", working_dir: dir, read_only: true } });
    expect(r.isError).toBeFalsy();
    expect(text(r)).toContain("looked around");
  });

  it("logs usage, counts failed reviews per task and escalates after three", async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "underling-mcp-")));
    const first = text(await client.callTool({ name: "delegate", arguments: { task: "look", working_dir: dir, read_only: true } }));
    expect(first).toMatch(/local tokens: \d+ out/);
    const key = /task_key: (\S+)/.exec(first)![1]!;

    for (let i = 1; i <= 3; i++) {
      if (i > 1) {
        const retry = await client.callTool({ name: "delegate", arguments: { task: "look again", working_dir: dir, read_only: true, task_key: key } });
        expect(text(retry)).toContain(`attempt ${i}`);
      }
      const verdict = text(await client.callTool({ name: "outcome", arguments: { task_key: key, working_dir: dir, verdict: "fail", note: "wrong" } }));
      expect(verdict).toContain(i < 3 ? `${i}/3 failure(s)` : "write this change yourself");
    }

    const refused = await client.callTool({ name: "delegate", arguments: { task: "once more", working_dir: dir, task_key: key } });
    expect(refused.isError).toBe(true);
    expect(text(refused)).toContain("escalated");

    const lines = readFileSync(join(home, ".underling", "usage.jsonl"), "utf8").trim().split(/\r?\n/).map((l) => JSON.parse(l));
    const mine = lines.filter((r) => r.task_key === key);
    expect(mine.filter((r) => r.kind === "delegation")).toHaveLength(3);
    expect(mine.filter((r) => r.kind === "outcome")).toHaveLength(3);
    expect(mine.filter((r) => r.kind === "escalated")).toEqual([expect.objectContaining({ working_dir: dir, failures: 3 })]);

    const status = text(await client.callTool({ name: "status", arguments: {} }));
    expect(status).toContain(`escalated: ${key}`);
  });

  it("refuses an outcome for an unknown task", async () => {
    const r = await client.callTool({ name: "outcome", arguments: { task_key: "nope", working_dir: home, verdict: "pass" } });
    expect(r.isError).toBe(true);
  });

  it("returns an error result for a bad working_dir", async () => {
    const r = await client.callTool({ name: "delegate", arguments: { task: "look", working_dir: join(home, "missing") } });
    expect(r.isError).toBe(true);
  });
});

describe("stdout hygiene", () => {
  it("writes nothing but JSON-RPC to stdout when idle", async () => {
    const child = spawn(process.execPath, ["dist/index.js"], {
      env: { ...process.env, HOME: home, USERPROFILE: home, UNDERLING_BASE_URL: "http://127.0.0.1:9/v1" },
    });
    let out = "";
    child.stdout.on("data", (b) => (out += b));
    await new Promise((r) => setTimeout(r, 1500));
    child.kill();
    expect(out).toBe("");
  });
});
