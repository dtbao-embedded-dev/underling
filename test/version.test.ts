import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { packageVersion } from "../src/version.js";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));

describe("version", () => {
  it("is read from package.json at run time, so a release does not change the bundle", () => {
    expect(packageVersion()).toBe(pkg.version);
  });

  it("keeps package-lock.json at the package version", () => {
    const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
    expect(lock.version).toBe(pkg.version);
    expect(lock.packages[""].version).toBe(pkg.version);
  });

  it("lists package-lock.json among the files the release script rewrites", () => {
    expect(readFileSync("docs/scripts/tool-release.py", "utf8")).toMatch(/VERSION_FILES = \[[^\]]*"package-lock\.json"/);
  });
});
