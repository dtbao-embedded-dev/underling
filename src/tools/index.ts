/**
 * Registry of the subagent's tools and the single entry point that runs one
 * call: availability check, argument errors and result capping in one place.
 */
import { SandboxError } from "../sandbox.js";
import { editFileTool } from "./edit-file.js";
import { finishTool } from "./finish.js";
import { grepTool } from "./grep.js";
import { listDirTool } from "./list-dir.js";
import { readFileTool } from "./read-file.js";
import { shellTool } from "./shell.js";
import { ToolArgError, type Tool, type ToolContext } from "./types.js";
import { writeFileTool } from "./write-file.js";

export type { Tool, ToolContext } from "./types.js";

const ALL: Tool[] = [readFileTool, listDirTool, grepTool, writeFileTool, editFileTool, shellTool, finishTool];

export function toolsFor(opts: { readOnly: boolean; shellAvailable: boolean }): Tool[] {
  return ALL.filter((t) => {
    if (opts.readOnly && t.mutates) return false;
    if (t.name === "shell" && !opts.shellAvailable) return false;
    return true;
  });
}

export function capText(text: string, cap: number): string {
  if (text.length <= cap) return text;
  return `${text.slice(0, cap)}\n...[truncated: ${text.length - cap} more characters]`;
}

export async function runTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext,
  opts: { readOnly: boolean },
): Promise<string> {
  const tool = ALL.find((t) => t.name === name);
  if (!tool) return `ERROR: unknown tool ${name}`;
  if (opts.readOnly && tool.mutates) return `ERROR: ${name} is not available in read-only mode`;
  try {
    return capText(await tool.run(args, ctx), ctx.cap);
  } catch (e) {
    if (e instanceof SandboxError || e instanceof ToolArgError) return `ERROR: ${e.message}`;
    const err = e as NodeJS.ErrnoException;
    return `ERROR in ${name}: ${err.code ? `${err.code} ` : ""}${err.message}`;
  }
}
