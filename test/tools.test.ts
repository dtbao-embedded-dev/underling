import { beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openSandbox } from "../src/sandbox.js";
import { resolveShell } from "../src/shell.js";
import { capText, runTool, toolsFor, type ToolContext } from "../src/tools/index.js";

let root: string;
let ctx: ToolContext;

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "underling-tools-")));
  mkdirSync(join(root, "src"));
  writeFileSync(join(root, "src", "calc.ts"), "export const add = 1;\nexport const sub = 2;\n");
  writeFileSync(join(root, "notes.md"), "add twice\nadd again\n");
  ctx = {
    sandbox: openSandbox(root),
    cap: 12000,
    shell: resolveShell(undefined),
    shellTimeoutSec: 30,
    touched: new Set(),
  };
});

describe("registry", () => {
  const names = (readOnly: boolean, shell: boolean) =>
    toolsFor({ readOnly, shellAvailable: shell }).map((t) => t.name).sort();

  it("offers every tool in write mode with a shell", () => {
    expect(names(false, true)).toEqual(
      ["edit_file", "finish", "grep", "list_dir", "read_file", "shell", "write_file"],
    );
  });

  it("removes write, edit and shell in read-only mode", () => {
    expect(names(true, true)).toEqual(["finish", "grep", "list_dir", "read_file"]);
  });

  it("drops shell when no shell is available", () => {
    expect(names(false, false)).not.toContain("shell");
  });

  it("refuses a mutating tool called in read-only mode", async () => {
    const r = await runTool("write_file", { path: "x.txt", content: "x" }, ctx, { readOnly: true });
    expect(r).toMatch(/not available/);
    expect(existsSync(join(root, "x.txt"))).toBe(false);
  });

  it("reports an unknown tool", async () => {
    expect(await runTool("format_disk", {}, ctx, { readOnly: false })).toMatch(/unknown tool/);
  });
});

describe("file tools", () => {
  it("reads a file, optionally a line range", async () => {
    expect(await runTool("read_file", { path: "src/calc.ts" }, ctx, { readOnly: false }))
      .toContain("export const sub");
    const ranged = await runTool("read_file", { path: "src/calc.ts", start_line: 2, end_line: 2 }, ctx, { readOnly: false });
    expect(ranged).toContain("sub");
    expect(ranged).not.toContain("add");
  });

  it("lists a directory with directories marked", async () => {
    const out = await runTool("list_dir", {}, ctx, { readOnly: false });
    expect(out.split("\n")).toEqual(["notes.md", "src/"]);
  });

  it("writes a file, creating parents, and records it as touched", async () => {
    await runTool("write_file", { path: "out/new.txt", content: "hello" }, ctx, { readOnly: false });
    expect(readFileSync(join(root, "out", "new.txt"), "utf8")).toBe("hello");
    expect([...ctx.touched]).toEqual(["out/new.txt"]);
  });

  it("edits a unique occurrence", async () => {
    const r = await runTool("edit_file", { path: "src/calc.ts", old_string: "sub = 2", new_string: "sub = 3" }, ctx, { readOnly: false });
    expect(r).toMatch(/edited/);
    expect(readFileSync(join(root, "src", "calc.ts"), "utf8")).toContain("sub = 3");
  });

  it("keeps replacement text literal, including $ patterns", async () => {
    await runTool("edit_file", { path: "src/calc.ts", old_string: "sub = 2", new_string: "sub = '$&$1'" }, ctx, { readOnly: false });
    expect(readFileSync(join(root, "src", "calc.ts"), "utf8")).toContain("sub = '$&$1'");
  });

  it("refuses an edit with no match or several matches", async () => {
    expect(await runTool("edit_file", { path: "notes.md", old_string: "missing", new_string: "x" }, ctx, { readOnly: false }))
      .toMatch(/not found/);
    expect(await runTool("edit_file", { path: "notes.md", old_string: "add", new_string: "x" }, ctx, { readOnly: false }))
      .toMatch(/2 times/);
  });

  it("refuses paths outside the sandbox", async () => {
    expect(await runTool("read_file", { path: "../../etc/passwd" }, ctx, { readOnly: false })).toMatch(/escapes/);
  });

  it("reports a missing required argument", async () => {
    expect(await runTool("read_file", {}, ctx, { readOnly: false })).toMatch(/path/);
  });

  it("greps with file:line results and skips .git", async () => {
    mkdirSync(join(root, ".git"));
    writeFileSync(join(root, ".git", "config"), "add");
    const out = await runTool("grep", { pattern: "^export const add" }, ctx, { readOnly: false });
    expect(out).toBe("src/calc.ts:1: export const add = 1;");
  });

  it("reports an invalid regular expression", async () => {
    expect(await runTool("grep", { pattern: "(" }, ctx, { readOnly: false })).toMatch(/invalid pattern/);
  });
});

describe("capText", () => {
  it("truncates long results and says how much was cut", () => {
    const out = capText("x".repeat(50), 10);
    expect(out.startsWith("x".repeat(10))).toBe(true);
    expect(out).toMatch(/40 more characters/);
  });
});

describe.skipIf(resolveShell(undefined) === undefined)("shell tool", () => {
  it("runs in the working directory and reports the exit code", async () => {
    const out = await runTool("shell", { command: "ls; echo done; exit 3" }, ctx, { readOnly: false });
    expect(out).toMatch(/exit code 3/);
    expect(out).toContain("notes.md");
    expect(out).toContain("done");
  });

  it("stops a command that exceeds the timeout", async () => {
    ctx.shellTimeoutSec = 1;
    const started = Date.now();
    const out = await runTool("shell", { command: "sleep 10" }, ctx, { readOnly: false });
    expect(out).toMatch(/timed out/);
    expect(Date.now() - started).toBeLessThan(8000);
  });
});
