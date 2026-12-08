import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConfigError, DEFAULTS, applyCall, loadConfig, resolveConfig } from "../src/config.js";

describe("resolveConfig precedence", () => {
  it("uses defaults when nothing is set", () => {
    const cfg = resolveConfig({ file: undefined, env: {} });
    expect(cfg.baseUrl).toBe(DEFAULTS.baseUrl);
    expect(cfg.model).toBeUndefined();
    expect(cfg.maxParallel).toBe(DEFAULTS.maxParallel);
    expect(cfg.contextTokens).toBeUndefined();
  });

  it("file overrides defaults and env overrides file", () => {
    const cfg = resolveConfig({
      file: { base_url: "http://file/v1", model: "file-model", max_parallel: 3 },
      env: { UNDERLING_MODEL: "env-model" },
    });
    expect(cfg.baseUrl).toBe("http://file/v1");
    expect(cfg.model).toBe("env-model");
    expect(cfg.maxParallel).toBe(3);
  });

  it("treats an empty environment value as unset", () => {
    const cfg = resolveConfig({
      file: { model: "file-model", context_tokens: 4096 },
      env: { UNDERLING_MODEL: "", UNDERLING_CONTEXT_TOKENS: "  " },
    });
    expect(cfg.model).toBe("file-model");
    expect(cfg.contextTokens).toBe(4096);
  });

  it("treats an unsubstituted plugin placeholder as unset", () => {
    const cfg = resolveConfig({
      file: { model: "file-model" },
      env: { UNDERLING_MODEL: "${user_config.model}", UNDERLING_MAX_PARALLEL: "${user_config.max_parallel}" },
    });
    expect(cfg.model).toBe("file-model");
    expect(cfg.maxParallel).toBe(DEFAULTS.maxParallel);
  });

  it("parses typed environment values", () => {
    const cfg = resolveConfig({
      file: undefined,
      env: {
        UNDERLING_MAX_PARALLEL: "6",
        UNDERLING_TEMPERATURE: "0.3",
        UNDERLING_ALLOW_SHELL: "false",
        UNDERLING_REVIEW_ON_FINISH: "off",
        UNDERLING_EXTRA_BODY: '{"top_k":20}',
      },
    });
    expect(cfg.maxParallel).toBe(6);
    expect(cfg.temperature).toBe(0.3);
    expect(cfg.allowShell).toBe(false);
    expect(cfg.reviewOnFinish).toBe(false);
    expect(DEFAULTS.reviewOnFinish).toBe(true);
    expect(cfg.extraBody).toEqual({ top_k: 20 });
  });

  it("applies the selected profile over env, and call fields over the profile", () => {
    const base = resolveConfig({
      file: {
        model: "file-model",
        profiles: { fast: { model: "fast-model", temperature: 0.7 } },
      },
      env: { UNDERLING_MODEL: "env-model" },
    });
    const fast = applyCall(base, { profile: "fast" });
    expect(fast.model).toBe("fast-model");
    expect(fast.temperature).toBe(0.7);
    const pinned = applyCall(base, { profile: "fast", temperature: 0 });
    expect(pinned.temperature).toBe(0);
  });

  it("selects the default profile from UNDERLING_PROFILE", () => {
    const cfg = resolveConfig({
      file: { profiles: { coder: { model: "coder-model" } } },
      env: { UNDERLING_PROFILE: "coder" },
    });
    expect(applyCall(cfg, {}).model).toBe("coder-model");
  });
});

describe("usage log", () => {
  it("defaults to usage.jsonl under the home directory, and is off without one", () => {
    const home = join(tmpdir(), "h");
    expect(resolveConfig({ file: undefined, env: {}, home }).usageLog).toBe(join(home, ".underling", "usage.jsonl"));
    expect(resolveConfig({ file: undefined, env: {} }).usageLog).toBeUndefined();
  });

  it("takes an explicit path, and off disables it", () => {
    const home = join(tmpdir(), "h");
    expect(resolveConfig({ file: { usage_log: "/l/u.jsonl" }, env: {}, home }).usageLog).toBe("/l/u.jsonl");
    expect(resolveConfig({ file: undefined, env: { UNDERLING_USAGE_LOG: "off" }, home }).usageLog).toBeUndefined();
  });

  it("reads max_failures, defaulting to 3", () => {
    expect(resolveConfig({ file: undefined, env: {} }).maxFailures).toBe(3);
    expect(resolveConfig({ file: undefined, env: { UNDERLING_MAX_FAILURES: "5" } }).maxFailures).toBe(5);
  });
});

describe("validation", () => {
  it("rejects a non-numeric number and names the key", () => {
    expect(() => resolveConfig({ file: undefined, env: { UNDERLING_MAX_PARALLEL: "many" } }))
      .toThrowError(/max_parallel/);
  });

  it("rejects a non-positive parallel width from the file", () => {
    expect(() => resolveConfig({ file: { max_parallel: 0 }, env: {} })).toThrowError(ConfigError);
  });

  it("rejects extra_body that is not a JSON object", () => {
    expect(() => resolveConfig({ file: undefined, env: { UNDERLING_EXTRA_BODY: "[1]" } }))
      .toThrowError(/extra_body/);
  });

  it("rejects an unknown profile", () => {
    const cfg = resolveConfig({ file: undefined, env: {} });
    expect(() => applyCall(cfg, { profile: "nope" })).toThrowError(/profile/);
  });

  it("rejects unknown keys in the config file", () => {
    expect(() => resolveConfig({ file: { modle: "typo" }, env: {} })).toThrowError(/modle/);
  });
});

describe("loadConfig", () => {
  it("reads the file named by UNDERLING_CONFIG", () => {
    const dir = mkdtempSync(join(tmpdir(), "underling-cfg-"));
    const path = join(dir, "config.json");
    writeFileSync(path, JSON.stringify({ model: "from-file" }));
    const cfg = loadConfig({ UNDERLING_CONFIG: path }, dir);
    expect(cfg.model).toBe("from-file");
    expect(cfg.configPath).toBe(path);
  });

  it("works without any config file", () => {
    const dir = mkdtempSync(join(tmpdir(), "underling-cfg-"));
    const cfg = loadConfig({}, dir);
    expect(cfg.configPath).toBeUndefined();
  });

  it("reports invalid JSON with the file path", () => {
    const dir = mkdtempSync(join(tmpdir(), "underling-cfg-"));
    const path = join(dir, "config.json");
    writeFileSync(path, "{ not json");
    expect(() => loadConfig({ UNDERLING_CONFIG: path }, dir)).toThrowError(/config\.json/);
  });
});
