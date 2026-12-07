import { describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  appendRecord,
  briefTokens,
  formatSummary,
  readRecords,
  summarize,
  type DelegationRecord,
  type EscalationRecord,
  type LedgerRecord,
} from "../src/ledger.js";

const tempRoot = () => realpathSync(mkdtempSync(join(tmpdir(), "underling-ledger-")));

function delegation(
  working_dir: string,
  task_key: string,
  local_output_tokens: number,
  brief_tokens: number,
): DelegationRecord {
  return {
    kind: "delegation",
    ts: "2024-01-01T00:00:00.000Z",
    working_dir,
    task_key,
    attempt: 1,
    status: "finished",
    iterations: 3,
    model: "fake-model",
    local_output_tokens,
    local_input_tokens: 42,
    usage_estimated: true,
    brief_tokens,
    duration_s: 1.5,
  };
}

const escalated = (working_dir: string, task_key: string): EscalationRecord => ({
  kind: "escalated",
  ts: "2024-01-01T00:00:00.000Z",
  working_dir,
  task_key,
  attempts: 3,
  failures: 3,
});

/** The records of the grouping case: two delegations for /a, one for /b, /a escalated on t1. */
function mixedRecords(): LedgerRecord[] {
  return [
    delegation("/a", "t1", 1000, 100),
    delegation("/a", "t2", 500, 50),
    delegation("/b", "t3", 200, 20),
    escalated("/a", "t1"),
    escalated("/a", "t1"),
  ];
}

describe("appendRecord / readRecords", () => {
  it("creates the missing directory and returns the records in order", () => {
    const root = tempRoot();
    const path = join(root, "nested", "deeper", "usage.jsonl");
    expect(existsSync(path)).toBe(false);
    appendRecord(path, delegation("/a", "t1", 10, 5));
    appendRecord(path, delegation("/b", "t2", 20, 6));
    expect(existsSync(path)).toBe(true);
    const lines = readFileSync(path, "utf8").trim().split("\n");
    expect(lines).toHaveLength(2);
    const records = readRecords(path);
    expect(records).toHaveLength(2);
    expect(records.map((r) => r.task_key)).toEqual(["t1", "t2"]);
    expect(records.map((r) => r.working_dir)).toEqual(["/a", "/b"]);
  });

  it("does nothing without a path and reads nothing from an undefined path", () => {
    expect(() => appendRecord(undefined, delegation("/a", "t1", 10, 5))).not.toThrow();
    expect(readRecords(undefined)).toEqual([]);
  });

  it("skips a malformed line", () => {
    const root = tempRoot();
    const path = join(root, "usage.jsonl");
    const body = [
      JSON.stringify(delegation("/a", "t1", 10, 5)),
      "not json",
      JSON.stringify(delegation("/a", "t2", 20, 6)),
    ].join("\n");
    writeFileSync(path, body + "\n");
    const records = readRecords(path);
    expect(records).toHaveLength(2);
    expect(records.map((r) => r.task_key)).toEqual(["t1", "t2"]);
  });
});

describe("summarize", () => {
  it("groups by working_dir, nets the saved tokens and dedupes escalations", () => {
    const ws = summarize(mixedRecords());
    expect(ws).toHaveLength(2);
    const a = ws[0]!;
    expect(a.working_dir).toBe("/a");
    expect(a.delegations).toBe(2);
    expect(a.local_output_tokens).toBe(1500);
    expect(a.brief_tokens).toBe(150);
    expect(a.net_saved_tokens).toBe(1350);
    expect(a.escalated).toEqual(["t1"]);
    expect(ws[1]!.working_dir).toBe("/b");
    expect(ws[1]!.delegations).toBe(1);
  });
});

describe("formatSummary", () => {
  it("says off, empty, or reports the saved and escalated tokens", () => {
    expect(formatSummary(undefined, [])).toBe("usage log: off");
    expect(formatSummary("/x.jsonl", [])).toContain("(empty)");
    const text = formatSummary("/x.jsonl", mixedRecords());
    expect(text).toContain("net saved ~");
    expect(text).toContain("escalated: t1");
  });
});

describe("briefTokens", () => {
  it("estimates about four characters per token", () => {
    expect(briefTokens("abcdefgh")).toBe(2);
    expect(briefTokens("abc")).toBe(1);
  });
});
