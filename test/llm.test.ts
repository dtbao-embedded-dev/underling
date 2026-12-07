import { afterEach, describe, expect, it } from "vitest";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { BackendError, chat, listModels, type Endpoint } from "../src/llm.js";

type Handler = (req: IncomingMessage, body: string, res: ServerResponse) => void;
let server: Server | undefined;

async function fake(handler: Handler): Promise<string> {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => handler(req, body, res));
  });
  await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
}

afterEach(async () => {
  await new Promise<void>((r) => (server ? server.close(() => r()) : r()));
  server = undefined;
});

const okReply = (content: string) =>
  JSON.stringify({ choices: [{ message: { role: "assistant", content, reasoning: "hidden" }, finish_reason: "stop" }], usage: { prompt_tokens: 12, completion_tokens: 3 } });

const ep = (baseUrl: string, over: Partial<Endpoint> = {}): Endpoint =>
  ({ baseUrl, apiKey: "k-123", requestTimeoutSec: 5, retries: 2, backoffMs: 10, ...over });

const req = { model: "m1", messages: [{ role: "user" as const, content: "hi" }], tools: [], temperature: 0, maxTokens: 64, extraBody: { top_k: 20 } };

describe("chat", () => {
  it("posts the OpenAI chat body with auth, extra fields and no reasoning echoed back", async () => {
    let seen: { auth?: string; url?: string; body?: Record<string, unknown> } = {};
    const url = await fake((r, body, res) => {
      seen = { auth: r.headers.authorization, url: r.url, body: JSON.parse(body) };
      res.end(okReply("hello"));
    });
    const out = await chat(ep(url), req);
    expect(seen.url).toBe("/v1/chat/completions");
    expect(seen.auth).toBe("Bearer k-123");
    expect(seen.body).toMatchObject({ model: "m1", temperature: 0, max_tokens: 64, top_k: 20 });
    expect(seen.body).not.toHaveProperty("tools"); // empty tool list is omitted
    expect(out.message).toEqual({ role: "assistant", content: "hello" });
    expect(out.usage?.prompt_tokens).toBe(12);
  });

  it("retries a 500 and then succeeds", async () => {
    let calls = 0;
    const url = await fake((_r, _b, res) => {
      calls++;
      if (calls === 1) { res.statusCode = 500; res.end("busy"); return; }
      res.end(okReply("second"));
    });
    expect((await chat(ep(url), req)).message.content).toBe("second");
    expect(calls).toBe(2);
  });

  it("does not retry a 400 and reports the server's message", async () => {
    let calls = 0;
    const url = await fake((_r, _b, res) => { calls++; res.statusCode = 400; res.end('{"error":{"message":"bad model"}}'); });
    await expect(chat(ep(url), req)).rejects.toThrow(/400.*bad model/);
    expect(calls).toBe(1);
  });

  it("gives up after the configured retries", async () => {
    let calls = 0;
    const url = await fake((_r, _b, res) => { calls++; res.statusCode = 503; res.end("down"); });
    await expect(chat(ep(url, { retries: 1 }), req)).rejects.toBeInstanceOf(BackendError);
    expect(calls).toBe(2);
  });

  it("aborts a request that exceeds the timeout", async () => {
    const url = await fake(() => { /* never answers */ });
    const started = Date.now();
    await expect(chat(ep(url, { requestTimeoutSec: 1, retries: 0 }), req)).rejects.toThrow(/timed out/);
    expect(Date.now() - started).toBeLessThan(4000);
  });

  it("stops at once when the caller's signal aborts", async () => {
    const url = await fake(() => { /* never answers */ });
    const ac = new AbortController();
    setTimeout(() => ac.abort(new Error("task timeout")), 100);
    await expect(chat(ep(url), req, ac.signal)).rejects.toThrow(/task timeout/);
  });

  it("reports an unreachable endpoint", async () => {
    await expect(chat(ep("http://127.0.0.1:9/v1", { retries: 0 }), req)).rejects.toThrow(/cannot reach/);
  });
});

describe("listModels", () => {
  it("returns ids and the context length when the server reports one", async () => {
    const url = await fake((_r, _b, res) =>
      res.end(JSON.stringify({ data: [{ id: "a", max_model_len: 262144 }, { id: "b" }] })));
    expect(await listModels(ep(url))).toEqual([{ id: "a", contextLength: 262144 }, { id: "b", contextLength: undefined }]);
  });
});
