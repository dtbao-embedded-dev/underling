import { beforeEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SandboxError, openSandbox } from "../src/sandbox.js";

let base: string;
let root: string;
let outside: string;

beforeEach(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), "underling-sbx-")));
  root = join(base, "work");
  outside = join(base, "secret");
  mkdirSync(join(root, "src"), { recursive: true });
  mkdirSync(outside);
  writeFileSync(join(outside, "key.txt"), "secret");
  writeFileSync(join(root, "src", "a.ts"), "export {}");
});

describe("openSandbox", () => {
  it("rejects a working_dir that does not exist", () => {
    expect(() => openSandbox(join(base, "missing"))).toThrowError(SandboxError);
  });

  it("resolves relative paths inside the root", () => {
    const sb = openSandbox(root);
    expect(sb.resolve("src/a.ts")).toBe(join(sb.root, "src", "a.ts"));
    expect(sb.resolve(".")).toBe(sb.root);
  });

  it("allows paths that do not exist yet", () => {
    const sb = openSandbox(root);
    expect(sb.resolve("new/dir/file.txt")).toBe(join(sb.root, "new", "dir", "file.txt"));
  });

  it("rejects parent traversal", () => {
    const sb = openSandbox(root);
    expect(() => sb.resolve("../secret/key.txt")).toThrowError(/escapes/);
    expect(() => sb.resolve("src/../../secret")).toThrowError(/escapes/);
  });

  it("rejects absolute paths outside the root and accepts those inside", () => {
    const sb = openSandbox(root);
    expect(() => sb.resolve(join(outside, "key.txt"))).toThrowError(/escapes/);
    expect(sb.resolve(join(root, "src"))).toBe(join(sb.root, "src"));
  });

  it("rejects a directory link that points outside the root", () => {
    const link = join(root, "link");
    // A junction needs no admin rights on Windows; elsewhere it is a symlink.
    symlinkSync(outside, link, "junction");
    const sb = openSandbox(root);
    expect(() => sb.resolve("link/key.txt")).toThrowError(/escapes/);
    expect(() => sb.resolve("link/new.txt")).toThrowError(/escapes/);
  });

  it("does not treat a sibling with a common prefix as inside", () => {
    mkdirSync(join(base, "work-evil"));
    const sb = openSandbox(root);
    expect(() => sb.resolve("../work-evil")).toThrowError(/escapes/);
  });

  it("relativises paths for display", () => {
    const sb = openSandbox(root);
    expect(sb.relative(join(sb.root, "src", "a.ts"))).toBe("src/a.ts");
  });
});
