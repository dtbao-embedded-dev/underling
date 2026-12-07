import { runShell } from "../shell.js";
import { str, type Tool } from "./types.js";

export const shellTool: Tool = {
  name: "shell",
  description: "Run a shell command in the working directory and return its exit code and combined output. Use for builds, tests and git inspection.",
  parameters: {
    type: "object",
    properties: { command: { type: "string", description: "Command line to run" } },
    required: ["command"],
  },
  mutates: true,
  async run(args, ctx) {
    if (!ctx.shell) return "ERROR: no shell is available (set shell_path)";
    const r = await runShell(ctx.shell, str(args, "command"), ctx.sandbox.root, ctx.shellTimeoutSec);
    if (r.timedOut) return `ERROR: command timed out after ${ctx.shellTimeoutSec}s\n${r.output}`.trimEnd();
    return `[exit code ${r.code}]\n${r.output}`.trimEnd();
  },
};
