import { describe, expect, it } from "vitest";
import { createGate } from "../src/gate.js";

const tick = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("createGate", () => {
  it("never runs more than its permits and starts waiters in FIFO order", async () => {
    const gate = createGate(2);
    let running = 0;
    let peak = 0;
    const started: number[] = [];
    const jobs = [0, 1, 2, 3, 4].map((i) =>
      gate.run(async () => {
        started.push(i);
        running++;
        peak = Math.max(peak, running);
        await tick(20);
        running--;
        return i;
      }),
    );
    await tick(5);
    expect(gate.stats()).toEqual({ running: 2, queued: 3, limit: 2 });
    expect(await Promise.all(jobs)).toEqual([0, 1, 2, 3, 4]);
    expect(peak).toBe(2);
    expect(started).toEqual([0, 1, 2, 3, 4]);
    expect(gate.stats()).toEqual({ running: 0, queued: 0, limit: 2 });
  });

  it("releases the permit when the job throws", async () => {
    const gate = createGate(1);
    await expect(gate.run(async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    expect(await gate.run(async () => "ok")).toBe("ok");
  });
});
