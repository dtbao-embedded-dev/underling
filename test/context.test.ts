import { describe, expect, it } from "vitest";
import { estimateTokens, trimToBudget } from "../src/context.js";
import type { ChatMessage } from "../src/llm.js";

function conversation(turns: number, toolChars: number): ChatMessage[] {
  const msgs: ChatMessage[] = [
    { role: "system", content: "system prompt" },
    { role: "user", content: "the task" },
  ];
  for (let i = 0; i < turns; i++) {
    msgs.push({
      role: "assistant",
      content: null,
      tool_calls: [{ id: `c${i}`, type: "function", function: { name: "read_file", arguments: `{"path":"f${i}"}` } }],
    });
    msgs.push({ role: "tool", tool_call_id: `c${i}`, content: `result ${i} ` + "x".repeat(toolChars) });
  }
  return msgs;
}

describe("estimateTokens", () => {
  it("grows with content and honours the calibration ratio", () => {
    const small = estimateTokens(conversation(1, 10));
    const big = estimateTokens(conversation(1, 4000));
    expect(big).toBeGreaterThan(small + 900);
    expect(estimateTokens(conversation(1, 4000), 2)).toBeCloseTo(big * 2, -1);
  });
});

describe("trimToBudget", () => {
  it("leaves a conversation under budget untouched", () => {
    const msgs = conversation(2, 10);
    const r = trimToBudget(msgs, 100000);
    expect(r.messages).toEqual(msgs);
    expect(r.elided).toBe(0);
  });

  it("elides the oldest tool results first and keeps system, task and the latest turn", () => {
    const msgs = conversation(6, 4000);
    const budget = 3500;
    const r = trimToBudget(msgs, budget);
    expect(estimateTokens(r.messages)).toBeLessThanOrEqual(budget);
    expect(r.messages[0]).toEqual(msgs[0]);
    expect(r.messages[1]).toEqual(msgs[1]);
    expect(r.messages.at(-1)).toEqual(msgs.at(-1));
    expect(String(r.messages[3]?.content)).toMatch(/elided/);
    expect(r.elided).toBeGreaterThan(0);
  });

  it("keeps every tool result paired with its assistant call", () => {
    const r = trimToBudget(conversation(8, 4000), 1500);
    const callIds = new Set(r.messages.flatMap((m) => m.tool_calls?.map((c) => c.id) ?? []));
    for (const m of r.messages.filter((x) => x.role === "tool")) {
      expect(callIds.has(m.tool_call_id ?? "")).toBe(true);
    }
  });
});
