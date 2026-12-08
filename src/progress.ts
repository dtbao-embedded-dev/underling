/**
 * What a running delegation is doing right now, in one line: the tool the local
 * model is calling, how long it has been at it and what it has produced so far.
 * The `delegate` tool sends this as a progress notification every
 * PROGRESS_INTERVAL_MS, so a caller waiting on a long task sees movement.
 */
import { log } from "./log.js";
import type { AgentProgress } from "./agent.js";

/** How often a running delegation tells its caller what it is doing. */
export const PROGRESS_INTERVAL_MS = 30_000;

/** The argument that best says what a tool call is aimed at, most specific first. */
const ARG_KEYS = ["path", "pattern", "command"] as const;
const MAX_ARG_CHARS = 60;

function shorten(value: string): string {
  const oneLine = value.replace(/\s+/g, " ").trim();
  return oneLine.length <= MAX_ARG_CHARS ? oneLine : `${oneLine.slice(0, MAX_ARG_CHARS)}…`;
}

/** `edit_file src/a.ts`: the tool name plus the one argument worth showing. */
export function describeCall(name: string, args: Record<string, unknown>): string {
  for (const key of ARG_KEYS) {
    const value = args[key];
    if (typeof value === "string" && value.trim()) return `${name} ${shorten(value)}`;
  }
  return name;
}

/** How long a delegation has been running: "45s", "1m30s", "12m05s". */
export function formatElapsed(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  if (minutes === 0) return `${total}s`;
  return `${minutes}m${String(total % 60).padStart(2, "0")}s`;
}

/** A token count for a one-line status: "850", "1.2k", "12.0k". */
export function formatTokens(n: number): string {
  return n < 1000 ? String(n) : `${(n / 1000).toFixed(1)}k`;
}

/**
 * The status line itself. Without a snapshot the delegation is still queued
 * behind the concurrency gate, which is what the caller needs to know.
 */
export function formatProgress(p: AgentProgress | undefined, elapsedS: number): string {
  if (!p) return `waiting for a model slot · ${formatElapsed(elapsedS)}`;
  const parts = [`iteration ${p.iteration}/${p.maxIters}`, formatElapsed(elapsedS), p.activity];
  if (p.touched > 0) parts.push(`${p.touched} file(s) written`);
  if (p.outputTokens > 0) parts.push(`${formatTokens(p.outputTokens)} tokens out`);
  return parts.join(" · ");
}

/**
 * Send `read()` every `intervalMs` until the returned function is called. A
 * notification that fails to go out is only logged: losing one must never stop
 * a delegation, and the timer must not keep the process alive.
 */
export function startHeartbeat(
  read: () => string,
  send: (message: string, tick: number) => Promise<void>,
  intervalMs: number = PROGRESS_INTERVAL_MS,
): () => void {
  let tick = 0;
  const timer = setInterval(() => {
    tick++;
    send(read(), tick).catch((e) => log("warn", `progress notification failed: ${(e as Error).message}`));
  }, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
