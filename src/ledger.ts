/**
 * Usage ledger: one JSON line per event in a local file, so the tokens moved
 * onto the local model and the tasks it could not finish can be reviewed
 * later, per working directory. Writing never throws: a broken ledger must not
 * fail a delegation.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { log } from "./log.js";

export type DelegationRecord = {
  kind: "delegation";
  ts: string;
  working_dir: string;
  task_key: string;
  attempt: number;
  status: string;
  iterations: number;
  model: string | undefined;
  /** Tokens the local model wrote — output the caller did not have to write. */
  local_output_tokens: number;
  local_input_tokens: number;
  usage_estimated: boolean;
  /** Estimated tokens of the task text the caller wrote to delegate. */
  brief_tokens: number;
  duration_s: number;
};

export type OutcomeRecord = {
  kind: "outcome";
  ts: string;
  working_dir: string;
  task_key: string;
  verdict: "pass" | "fail";
  failures: number;
  note?: string;
};

export type EscalationRecord = {
  kind: "escalated";
  ts: string;
  working_dir: string;
  task_key: string;
  attempts: number;
  failures: number;
};

export type LedgerRecord = DelegationRecord | OutcomeRecord | EscalationRecord;

/** About four characters per token, the same rule the context budget uses. */
export const briefTokens = (task: string): number => Math.ceil(task.length / 4);

export function appendRecord(path: string | undefined, record: LedgerRecord): void {
  if (!path) return;
  try {
    mkdirSync(dirname(path), { recursive: true });
    appendFileSync(path, JSON.stringify(record) + "\n");
  } catch (e) {
    log("warn", `usage log ${path}: ${(e as Error).message}`);
  }
}

/** Every well-formed record in the file; malformed lines are skipped. */
export function readRecords(path: string | undefined): LedgerRecord[] {
  if (!path || !existsSync(path)) return [];
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (e) {
    log("warn", `usage log ${path}: ${(e as Error).message}`);
    return [];
  }
  const out: LedgerRecord[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line) as LedgerRecord;
      if (r && typeof r === "object" && typeof r.kind === "string" && typeof r.working_dir === "string") out.push(r);
    } catch {
      // a torn or hand-edited line: skip it
    }
  }
  return out;
}

export type WorkspaceSummary = {
  working_dir: string;
  delegations: number;
  local_output_tokens: number;
  brief_tokens: number;
  /** local_output_tokens - brief_tokens: a rough estimate of the caller's output saved. */
  net_saved_tokens: number;
  escalated: string[];
};

export function summarize(records: LedgerRecord[]): WorkspaceSummary[] {
  const by = new Map<string, WorkspaceSummary>();
  const of = (dir: string): WorkspaceSummary => {
    let w = by.get(dir);
    if (!w) {
      w = { working_dir: dir, delegations: 0, local_output_tokens: 0, brief_tokens: 0, net_saved_tokens: 0, escalated: [] };
      by.set(dir, w);
    }
    return w;
  };
  for (const r of records) {
    const w = of(r.working_dir);
    if (r.kind === "delegation") {
      w.delegations++;
      w.local_output_tokens += r.local_output_tokens;
      w.brief_tokens += r.brief_tokens;
      w.net_saved_tokens = w.local_output_tokens - w.brief_tokens;
    } else if (r.kind === "escalated" && !w.escalated.includes(r.task_key)) {
      w.escalated.push(r.task_key);
    }
  }
  return [...by.values()].sort((a, b) => b.delegations - a.delegations);
}

/** Human-readable report for the status tool. */
export function formatSummary(path: string | undefined, records: LedgerRecord[]): string {
  if (!path) return "usage log: off";
  const ws = summarize(records);
  if (!ws.length) return `usage log: ${path} (empty)`;
  const total = ws.reduce(
    (t, w) => ({ d: t.d + w.delegations, o: t.o + w.local_output_tokens, b: t.b + w.brief_tokens, e: t.e + w.escalated.length }),
    { d: 0, o: 0, b: 0, e: 0 },
  );
  const lines = [
    `usage log: ${path}`,
    `total: ${total.d} delegation(s), local output ${total.o} tokens, briefs ${total.b} tokens, net saved ~${total.o - total.b} tokens, ${total.e} escalated task(s)`,
  ];
  for (const w of ws) {
    lines.push(`  ${w.working_dir}: ${w.delegations} delegation(s), net saved ~${w.net_saved_tokens} tokens` +
      (w.escalated.length ? `, escalated: ${w.escalated.join(", ")}` : ""));
  }
  return lines.join("\n");
}
