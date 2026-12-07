import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { optStr, str, type Tool } from "./types.js";

const SKIP_DIRS = new Set([".git", "node_modules"]);
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_HITS = 200;

function* walk(dir: string): Generator<string> {
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, d.name);
    if (d.isDirectory()) {
      if (!SKIP_DIRS.has(d.name)) yield* walk(full);
    } else if (d.isFile()) {
      yield full;
    }
  }
}

export const grepTool: Tool = {
  name: "grep",
  description: "Search files for a regular expression. Returns 'path:line: text' for each match (max 200). Skips .git and node_modules.",
  parameters: {
    type: "object",
    properties: {
      pattern: { type: "string", description: "JavaScript regular expression" },
      path: { type: "string", description: "File or directory to search, relative to the working directory" },
      ignore_case: { type: "boolean", description: "Case-insensitive match" },
    },
    required: ["pattern"],
  },
  mutates: false,
  async run(args, ctx) {
    let rx: RegExp;
    try {
      rx = new RegExp(str(args, "pattern"), args.ignore_case === true ? "i" : "");
    } catch (e) {
      return `ERROR: invalid pattern: ${(e as Error).message}`;
    }
    const base = ctx.sandbox.resolve(optStr(args, "path") ?? ".");
    const files = statSync(base).isDirectory() ? walk(base) : [base];
    const hits: string[] = [];
    for (const file of files) {
      if (statSync(file).size > MAX_FILE_BYTES) continue;
      const text = readFileSync(file, "utf8");
      if (text.includes("\u0000")) continue; // binary
      const lines = text.split("\n");
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i] ?? "";
        if (!rx.test(line)) continue;
        hits.push(`${ctx.sandbox.relative(file)}:${i + 1}: ${line.trim()}`);
        if (hits.length >= MAX_HITS) return `${hits.join("\n")}\n(stopped at ${MAX_HITS} matches)`;
      }
    }
    return hits.length ? hits.join("\n") : "(no matches)";
  },
};
