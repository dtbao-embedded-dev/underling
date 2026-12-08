import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startProgress } from "../src/mcp/delegate.js";
import { describeCall, formatElapsed, formatProgress, formatTokens, startHeartbeat } from "../src/progress.js";

describe("describeCall", () => {
  it("names the tool and its path, pattern or command", () => {
    expect(describeCall("edit_file", { path: "src/a.ts", old: "x" })).toBe("edit_file src/a.ts");
    expect(describeCall("grep", { pattern: "foo\\(" })).toBe("grep foo\\(");
    expect(describeCall("list_dir", {})).toBe("list_dir");
  });

  it("flattens and cuts a long argument", () => {
    const out = describeCall("shell", { command: `npm  test\n${"x".repeat(100)}` });
    expect(out.startsWith("shell npm test x")).toBe(true);
    expect(out.endsWith("…")).toBe(true);
    expect(out.length).toBe("shell ".length + 60 + 1);
  });
});

describe("formatting", () => {
  it("formats elapsed time and token counts", () => {
    expect(formatElapsed(45.7)).toBe("45s");
    expect(formatElapsed(90)).toBe("1m30s");
    expect(formatElapsed(725)).toBe("12m05s");
    expect(formatTokens(850)).toBe("850");
    expect(formatTokens(1234)).toBe("1.2k");
  });

  it("reports a queued call and a running one", () => {
    expect(formatProgress(undefined, 12)).toBe("waiting for a model slot · 12s");
    expect(formatProgress({ iteration: 3, maxIters: 40, activity: "edit_file a.ts", touched: 0, outputTokens: 0 }, 90))
      .toBe("iteration 3/40 · 1m30s · edit_file a.ts");
    expect(formatProgress({ iteration: 3, maxIters: 40, activity: "grep x", touched: 2, outputTokens: 1500 }, 5))
      .toBe("iteration 3/40 · 5s · grep x · 2 file(s) written · 1.5k tokens out");
  });
});

describe("heartbeat", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("sends the latest line each interval until stopped", async () => {
    let line = "a";
    const send = vi.fn(async () => {});
    const stop = startHeartbeat(() => line, send, 30_000);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(send).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    line = "b";
    await vi.advanceTimersByTimeAsync(30_000);
    expect(send.mock.calls).toEqual([["a", 1], ["b", 2]]);
    stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("survives a failed send", async () => {
    const send = vi.fn(async () => { throw new Error("closed"); });
    const stop = startHeartbeat(() => "x", send, 1000);
    await vi.advanceTimersByTimeAsync(2000);
    expect(send).toHaveBeenCalledTimes(2);
    stop();
  });

  it("sends MCP progress notifications only when the client gave a token", async () => {
    const sendNotification = vi.fn(async () => {});
    const extra = { _meta: { progressToken: "t1" }, sendNotification } as never;
    const stop = startProgress(extra, () => "iteration 1/40", 30_000);
    await vi.advanceTimersByTimeAsync(30_000);
    stop();
    expect(sendNotification).toHaveBeenCalledWith({
      method: "notifications/progress",
      params: { progressToken: "t1", progress: 1, message: "iteration 1/40" },
    });

    const silent = vi.fn(async () => {});
    startProgress({ sendNotification: silent } as never, () => "x", 30_000)();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(silent).not.toHaveBeenCalled();
  });
});
