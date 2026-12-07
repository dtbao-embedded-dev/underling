import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { str, type Tool } from "./types.js";

export const writeFileTool: Tool = {
  name: "write_file",
  description: "Create or overwrite a file with the given content. Parent directories are created.",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: "File path relative to the working directory" },
      content: { type: "string", description: "Full new content of the file" },
    },
    required: ["path", "content"],
  },
  mutates: true,
  async run(args, ctx) {
    const full = ctx.sandbox.resolve(str(args, "path"));
    const content = str(args, "content");
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
    const rel = ctx.sandbox.relative(full);
    ctx.touched.add(rel);
    return `wrote ${content.length} characters to ${rel}`;
  },
};
