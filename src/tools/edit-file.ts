import { readFileSync, writeFileSync } from "node:fs";
import { str, type Tool } from "./types.js";

export const editFileTool: Tool = {
  name: "edit_file",
  description: "Replace exactly one occurrence of old_string with new_string in a file. Fails when old_string is missing or appears more than once; include more surrounding text to make it unique.",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: "File path relative to the working directory" },
      old_string: { type: "string", description: "Exact text to replace" },
      new_string: { type: "string", description: "Replacement text" },
    },
    required: ["path", "old_string", "new_string"],
  },
  mutates: true,
  async run(args, ctx) {
    const full = ctx.sandbox.resolve(str(args, "path"));
    const oldStr = str(args, "old_string");
    const newStr = str(args, "new_string");
    if (oldStr === "") return "ERROR: old_string must not be empty";
    const text = readFileSync(full, "utf8");
    const first = text.indexOf(oldStr);
    if (first < 0) return `ERROR: old_string not found in ${str(args, "path")}`;
    let count = 0;
    for (let i = first; i >= 0; i = text.indexOf(oldStr, i + oldStr.length)) count++;
    if (count > 1) return `ERROR: old_string occurs ${count} times in ${str(args, "path")}; make it unique`;
    // Slice rather than String.replace, so `$&` in new_string stays literal.
    writeFileSync(full, text.slice(0, first) + newStr + text.slice(first + oldStr.length));
    const rel = ctx.sandbox.relative(full);
    ctx.touched.add(rel);
    return `edited ${rel}`;
  },
};
