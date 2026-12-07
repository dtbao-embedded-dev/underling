/**
 * Counts attempts and failures per task, keyed by working directory and task
 * key, so a task that keeps failing on the local model is handed back to the
 * caller after `limit` failures.
 *
 * An attempt fails when it stops at max_iters or timeout, when the caller
 * reports a failed review through `outcome`, or when the same task is delegated
 * again before its previous attempt was judged. A backend or setup error is not
 * the model's failure and is not counted.
 */
import type { DelegationStatus } from "./agent.js";

export type Verdict = "pass" | "fail";

export type TaskState = {
  attempts: number;
  failures: number;
  /** The latest attempt ran and has not been judged yet. */
  open: boolean;
  escalated: boolean;
  passed: boolean;
};

/** What a state change produced; `escalated` is true only on the change that crossed the limit. */
export type Change = { state: TaskState; escalated: boolean };

export type Attempts = {
  /** Register a new attempt; an unjudged previous attempt counts as failed. */
  start(dir: string, key: string): Change;
  /** Record how the attempt ended on the server side. */
  end(dir: string, key: string, status: DelegationStatus): Change;
  /** Record the caller's review of the latest attempt. */
  judge(dir: string, key: string, verdict: Verdict): Change;
  get(dir: string, key: string): TaskState | undefined;
  /** A fresh key, unique within this server process. */
  newKey(): string;
};

const AUTO_FAIL: ReadonlySet<DelegationStatus> = new Set(["max_iters", "timeout"]);

export function createAttempts(limit: number): Attempts {
  const tasks = new Map<string, TaskState>();
  let counter = 0;
  const id = (dir: string, key: string): string => `${dir}\u0000${key}`;

  const stateOf = (dir: string, key: string): TaskState => {
    let s = tasks.get(id(dir, key));
    if (!s) {
      s = { attempts: 0, failures: 0, open: false, escalated: false, passed: false };
      tasks.set(id(dir, key), s);
    }
    return s;
  };

  const fail = (s: TaskState): boolean => {
    s.failures++;
    if (s.escalated || s.failures < limit) return false;
    s.escalated = true;
    return true;
  };

  return {
    start(dir, key) {
      const s = stateOf(dir, key);
      const escalated = s.open ? fail(s) : false;
      s.attempts++;
      s.open = true;
      s.passed = false;
      return { state: { ...s }, escalated };
    },
    end(dir, key, status) {
      const s = stateOf(dir, key);
      let escalated = false;
      if (status === "error") {
        s.attempts = Math.max(0, s.attempts - 1);
        s.open = false;
      } else if (AUTO_FAIL.has(status)) {
        s.open = false;
        escalated = fail(s);
      }
      return { state: { ...s }, escalated };
    },
    judge(dir, key, verdict) {
      const s = stateOf(dir, key);
      let escalated = false;
      if (verdict === "pass") {
        s.passed = true;
        s.open = false;
      } else if (s.open) {
        s.open = false;
        escalated = fail(s);
      }
      return { state: { ...s }, escalated };
    },
    get: (dir, key) => {
      const s = tasks.get(id(dir, key));
      return s ? { ...s } : undefined;
    },
    newKey: () => `t${++counter}-${Date.now().toString(36)}`,
  };
}
