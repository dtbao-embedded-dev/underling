import { readFileSync } from "node:fs";
import { optInt, str, type Tool } from "./types.js";

export const readFileTool: Tool = {
  name: "read_file",
  description: "Read a text file. Optionally pass start_line/end_line (1-based, inclusive) for a slice of a large file.",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: "File path relative to the working directory" },
      start_line: { type: "integer", description: "First line to return (1-based)" },
      end_line: { type: "integer", description: "Last line to return (inclusive)" },
    },
    required: ["path"],
  },
  mutates: false,
  async run(args, ctx) {
    const text = readFileSync(ctx.sandbox.resolve(str(args, "path")), "utf8");
    const start = optInt(args, "start_line");
    const end = optInt(args, "end_line");
    if (start === undefined && end === undefined) return text;
    const lines = text.split("\n");
    return lines.slice(Math.max(1, start ?? 1) - 1, end ?? lines.length).join("\n");
  },
};
