import { describe, expect, it } from "vitest";
import { createAttempts } from "../src/attempts.js";

const DIR = "/w";
const KEY = "k";

describe("createAttempts", () => {
  it("passes an attempt that finished and was judged a pass", () => {
    const attempts = createAttempts(3);
    attempts.start(DIR, KEY);
    attempts.end(DIR, KEY, "finished");
    const { state, escalated } = attempts.judge(DIR, KEY, "pass");
    expect(escalated).toBe(false);
    expect(state.failures).toBe(0);
    expect(state.passed).toBe(true);
    expect(state.escalated).toBe(false);
  });

  it("counts max_iters once and does not double-count a later failed review", () => {
    const attempts = createAttempts(3);
    attempts.start(DIR, KEY);
    const ended = attempts.end(DIR, KEY, "max_iters");
    expect(ended.state.failures).toBe(1);
    const judged = attempts.judge(DIR, KEY, "fail");
    expect(judged.state.failures).toBe(1);
    expect(judged.escalated).toBe(false);
  });

  it("counts a timeout as one failure", () => {
    const attempts = createAttempts(3);
    attempts.start(DIR, KEY);
    const { state } = attempts.end(DIR, KEY, "timeout");
    expect(state.failures).toBe(1);
  });

  it("does not count a backend error and gives the attempt back", () => {
    const attempts = createAttempts(3);
    const started = attempts.start(DIR, KEY);
    expect(started.state.attempts).toBe(1);
    const { state } = attempts.end(DIR, KEY, "error");
    expect(state.attempts).toBe(0);
    expect(state.failures).toBe(0);
  });

  it("counts an unjudged attempt as failed when the same task starts again", () => {
    const attempts = createAttempts(3);
    attempts.start(DIR, KEY);
    const { state, escalated } = attempts.start(DIR, KEY);
    expect(state.failures).toBe(1);
    expect(state.attempts).toBe(2);
    expect(escalated).toBe(false);
  });

  it("escalates once when the limit of failures is reached", () => {
    const attempts = createAttempts(3);
    for (let i = 0; i < 2; i++) {
      attempts.start(DIR, KEY);
      attempts.end(DIR, KEY, "finished");
      const { escalated } = attempts.judge(DIR, KEY, "fail");
      expect(escalated).toBe(false);
    }
    attempts.start(DIR, KEY);
    attempts.end(DIR, KEY, "finished");
    const third = attempts.judge(DIR, KEY, "fail");
    expect(third.escalated).toBe(true);
    expect(third.state.escalated).toBe(true);
    const fourth = attempts.judge(DIR, KEY, "fail");
    expect(fourth.escalated).toBe(false);
  });

  it("keeps tasks with different dirs or keys independent", () => {
    const attempts = createAttempts(3);
    for (let i = 0; i < 3; i++) {
      attempts.start(DIR, KEY);
      attempts.end(DIR, KEY, "finished");
      attempts.judge(DIR, KEY, "fail");
    }
    expect(attempts.get(DIR, KEY)?.failures).toBe(3);
    expect(attempts.get("/x", KEY)).toBeUndefined();
    expect(attempts.get(DIR, "other")).toBeUndefined();
  });

  it("returns distinct keys from newKey", () => {
    const attempts = createAttempts(3);
    const first = attempts.newKey();
    const second = attempts.newKey();
    expect(first).not.toBe(second);
  });
});
