import { readdirSync, statSync } from "node:fs";
import { optStr, type Tool } from "./types.js";

export const listDirTool: Tool = {
  name: "list_dir",
  description: "List a directory's entries; directories end with '/'. Defaults to the working directory.",
  parameters: {
    type: "object",
    properties: { path: { type: "string", description: "Directory relative to the working directory" } },
    required: [],
  },
  mutates: false,
  async run(args, ctx) {
    const dir = ctx.sandbox.resolve(optStr(args, "path") ?? ".");
    if (!statSync(dir).isDirectory()) return `ERROR: ${optStr(args, "path")} is not a directory`;
    const entries = readdirSync(dir, { withFileTypes: true })
      .map((d) => d.name + (d.isDirectory() ? "/" : ""))
      .sort();
    return entries.length ? entries.join("\n") : "(empty directory)";
  },
};
