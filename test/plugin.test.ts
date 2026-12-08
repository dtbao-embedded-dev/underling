import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { CONFIG_KEYS, DEFAULTS, describeConfig } from "../src/config.js";

const json = (p: string) => JSON.parse(readFileSync(p, "utf8"));

function nudge(input: string): string {
  const r = spawnSync(process.execPath, ["hooks/nudge.mjs"], { input, encoding: "utf8" });
  expect(r.status).toBe(0);
  return r.stdout;
}

describe("plugin manifests", () => {
  it("keeps plugin.json in step with package.json", () => {
    const plugin = json(".claude-plugin/plugin.json");
    const pkg = json("package.json");
    // Claude Code shows the tools as "Plugin Subagent Local", from the plugin name and server key.
    expect(plugin.name).toBe("subagent");
    expect(plugin.version).toBe(pkg.version);
    expect(plugin.license).toBe(pkg.license);
  });

  it("declares every config key as a user setting without defaults, so the config file is not overridden", () => {
    const { userConfig } = json(".claude-plugin/plugin.json");
    expect(Object.keys(userConfig).sort()).toEqual([...CONFIG_KEYS].sort());
    for (const opt of Object.values(userConfig) as Array<Record<string, unknown>>) {
      expect(opt).not.toHaveProperty("default");
      expect(opt.title).toBeTruthy();
      expect(opt.description).toBeTruthy();
    }
    expect(userConfig.api_key.sensitive).toBe(true);
  });

  it("registers the bundled server and passes every user setting through", () => {
    // Declared inline: a root .mcp.json is also read as the project's own MCP config
    // when Claude Code runs inside a clone, where ${CLAUDE_PLUGIN_ROOT} is not set.
    expect(existsSync(".mcp.json")).toBe(false);
    const server = json(".claude-plugin/plugin.json").mcpServers.local;
    expect(server.command).toBe("node");
    expect(server.args).toEqual(["${CLAUDE_PLUGIN_ROOT}/dist/index.js"]);
    expect(existsSync("dist/index.js")).toBe(true);
    const { userConfig } = json(".claude-plugin/plugin.json");
    for (const key of Object.keys(userConfig)) {
      expect(server.env[`UNDERLING_${key.toUpperCase()}`]).toBe(`\${user_config.${key}}`);
    }
  });

  it("gives the installer a flag per user setting, in order, with the server's defaults", () => {
    const r = spawnSync(process.execPath, ["scripts/install.mjs", "--help"], { encoding: "utf8" });
    expect(r.status).toBe(0);
    const rows = [...r.stdout.matchAll(/^ {4}--([a-z-]+) <[^>]+> +.*?(?:\(default ([^)]*)\))?$/gm)]
      .map((m) => ({ key: m[1]!.replace(/-/g, "_"), def: m[2] }))
      .filter((row) => CONFIG_KEYS.includes(row.key));
    expect(rows.map((row) => row.key)).toEqual(Object.keys(json(".claude-plugin/plugin.json").userConfig));
    // Defaults that are plain values must be the ones the server really uses.
    const server = describeConfig(DEFAULTS);
    for (const { key, def } of rows) {
      if (def !== undefined && /^(\d+(\.\d+)?|true|false)$/.test(def)) expect(String(server[key])).toBe(def);
    }
    expect(rows.find((row) => row.key === "base_url")?.def).toBe(server.base_url);
  });

  it("lists the plugin at the repository root in the marketplace", () => {
    const m = json(".claude-plugin/marketplace.json");
    expect(m.plugins).toEqual([expect.objectContaining({ name: "subagent", source: "./" })]);
  });

  it("gives every skill and agent a description", () => {
    for (const dir of readdirSync("skills")) {
      const text = readFileSync(join("skills", dir, "SKILL.md"), "utf8");
      expect(text).toMatch(/^---\n[\s\S]*?description: \S[\s\S]*?\n---\n/);
    }
    const agent = readFileSync("agents/dispatcher.md", "utf8");
    expect(agent).toMatch(/^---\nname: dispatcher\n/);
    expect(agent).toContain("mcp__plugin_subagent_local__delegate");
  });
});

describe("UserPromptSubmit nudge hook", () => {
  const prompt = (p: string) => JSON.stringify({ hook_event_name: "UserPromptSubmit", prompt: p });

  it("adds context when the user asks for the local model", () => {
    const out = JSON.parse(nudge(prompt("Delegate this to the local LLM please")));
    expect(out.hookSpecificOutput.hookEventName).toBe("UserPromptSubmit");
    expect(out.hookSpecificOutput.additionalContext).toMatch(/delegate/);
  });

  it("adds context for bulk mechanical work", () => {
    expect(nudge(prompt("add a license header to every file in src"))).toContain("additionalContext");
  });

  it("stays silent for an ordinary prompt", () => {
    expect(nudge(prompt("why does the login page crash?"))).toBe("");
  });

  it("stays silent on malformed input", () => {
    expect(nudge("not json")).toBe("");
  });
});
