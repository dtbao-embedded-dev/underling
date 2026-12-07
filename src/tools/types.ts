/**
 * Shared shape of the tools a subagent may call, and argument helpers.
 */
import type { Sandbox } from "../sandbox.js";
import type { Shell } from "../shell.js";

export type ToolContext = {
  sandbox: Sandbox;
  /** Max characters of any tool result fed back to the model. */
  cap: number;
  shell: Shell | undefined;
  shellTimeoutSec: number;
  /** Root-relative paths written or edited during this delegation. */
  touched: Set<string>;
};

export type JsonSchema = {
  type: "object";
  properties: Record<string, { type: string; description: string }>;
  required: string[];
};

export type Tool = {
  name: string;
  description: string;
  parameters: JsonSchema;
  /** True when the tool can change files or run commands. */
  mutates: boolean;
  run(args: Record<string, unknown>, ctx: ToolContext): Promise<string>;
};

export class ToolArgError extends Error {}

export function str(args: Record<string, unknown>, key: string): string {
  const v = args[key];
  if (typeof v !== "string") throw new ToolArgError(`argument "${key}" is required and must be a string`);
  return v;
}

export function optStr(args: Record<string, unknown>, key: string): string | undefined {
  const v = args[key];
  return v === undefined || v === null ? undefined : String(v);
}

export function optInt(args: Record<string, unknown>, key: string): number | undefined {
  const v = args[key];
  if (v === undefined || v === null) return undefined;
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isInteger(n)) throw new ToolArgError(`argument "${key}" must be an integer`);
  return n;
}
