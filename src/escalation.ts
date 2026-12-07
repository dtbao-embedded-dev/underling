/**
 * A task that failed max_failures times on the local model is handed back to
 * the caller: logged once in the usage ledger, and announced in tool results.
 */
import type { TaskState } from "./attempts.js";
import type { Config } from "./config.js";
import { appendRecord } from "./ledger.js";
import { log } from "./log.js";

export function escalationNotice(key: string, limit: number): string {
  return `underling: task ${key} failed ${limit} time(s) on the local model and has been logged as escalated. ` +
    "Do not delegate it again: write this change yourself.";
}

export function recordEscalation(cfg: Config, workingDir: string, key: string, state: TaskState): void {
  appendRecord(cfg.usageLog, {
    kind: "escalated",
    ts: new Date().toISOString(),
    working_dir: workingDir,
    task_key: key,
    attempts: state.attempts,
    failures: state.failures,
  });
  log("warn", `task ${key} in ${workingDir} escalated after ${state.failures} failure(s)`);
}
