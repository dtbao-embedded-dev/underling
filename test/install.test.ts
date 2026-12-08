// Black-box tests for scripts/install.mjs. The script is spawned, never imported
// (it is plain JavaScript), against a fake `claude` CLI that records every call
// and keeps marketplace/plugin state in a JSON file. Every run passes --target
// and --source and points UNDERLING_CONFIG into a temp dir, so the real
// ~/.claude, ~/.underling and Claude Code install are never touched.
import { describe, expect, it, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../scripts/install.mjs", import.meta.url));
const REPO = fileURLToPath(new URL("..", import.meta.url));
const BEGIN = "<!-- underling:begin -->";
const END = "<!-- underling:end -->";
const SOURCE = "# Rules\n\nrule one\n";
// Port 9 (discard) is closed on test machines, so the endpoint check fails fast.
const DEAD = "http://127.0.0.1:9/v1";

const FAKE_CLAUDE = String.raw`
import fs from "node:fs";
import path from "node:path";
const args = process.argv.slice(2);
const stateFile = process.env.FAKE_CLAUDE_STATE;
const state = JSON.parse(fs.readFileSync(stateFile, "utf8"));
let input = "";
try { input = fs.readFileSync(0, "utf8"); } catch {}
state.calls.push({ args, input });
const save = () => fs.writeFileSync(stateFile, JSON.stringify(state));
const cmd = args.filter((a) => !a.startsWith("--")).slice(0, 3).join(" ");
const fail = process.env.FAKE_CLAUDE_FAIL;
if (fail && cmd.startsWith(fail)) { save(); console.error("boom"); process.exit(1); }
if (args[0] === "--version") console.log("2.1.339 (Claude Code)");
else if (cmd === "plugin list") console.log(JSON.stringify(state.plugins));
else if (cmd === "plugin marketplace list") console.log(JSON.stringify(state.marketplaces));
else if (cmd.startsWith("plugin marketplace add")) {
  const src = args[3];
  state.marketplaces.push(fs.existsSync(src) ? { name: "underling", source: "directory", path: src } : { name: "underling", source: "github", repo: src });
} else if (cmd.startsWith("plugin install")) {
  // Like Claude Code, keep a copy under <config>/plugins/cache/<marketplace>/<plugin>/<version>.
  const installPath = path.join(process.env.CLAUDE_CONFIG_DIR, "plugins", "cache", "underling", args[2].split("@")[0], "0.2.0");
  fs.mkdirSync(installPath, { recursive: true });
  state.plugins.push({ id: args[2], version: "0.2.0", scope: args[args.indexOf("--scope") + 1], enabled: true, installPath });
} else if (cmd.startsWith("plugin uninstall")) {
  // An uninstall drops the plugin's saved settings but leaves its cached copy.
  state.plugins = state.plugins.filter((p) => p.id !== args[2]);
  if (args[2] === "subagent@underling") delete state.config;
  else delete state.legacyConfig;
} else if (cmd.startsWith("plugin configure") && args.includes("--json")) {
  const config = (args[2] === "subagent@underling" ? state.config : state.legacyConfig) ?? {};
  console.log(JSON.stringify({ schema: { api_key: { sensitive: true } }, inputs: config, configured: Object.keys(config) }));
} else if (cmd.startsWith("plugin configure")) state.config = { ...state.config, ...JSON.parse(input) };
else if (cmd.startsWith("plugin details")) {
  console.log("underling 0.2.0\n\nComponent inventory\n  Skills (3)  underling, delegate, status\n  Agents (1)  dispatcher\n  MCP servers (1)  underling\n\nProjected token cost\n  Always-on:   ~500 tok   added to every session");
}
save();
`;

type State = {
  calls: { args: string[]; input: string }[];
  plugins: { id: string; version: string; scope: string; installPath?: string }[];
  marketplaces: { name: string; source: string; path?: string; repo?: string }[];
  config?: Record<string, string>;
  legacyConfig?: Record<string, string>;
};

const dirs: string[] = [];

function setup(targetContent?: string, sourceContent: string = SOURCE, state: Partial<State> = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "underling-install-"));
  dirs.push(dir);
  const src = path.join(dir, "src.md");
  fs.writeFileSync(src, sourceContent);
  const target = path.join(dir, "CLAUDE.md");
  if (targetContent !== undefined) fs.writeFileSync(target, targetContent);
  const fake = path.join(dir, "fake-claude.mjs");
  fs.writeFileSync(fake, FAKE_CLAUDE);
  const stateFile = path.join(dir, "state.json");
  fs.writeFileSync(stateFile, JSON.stringify({ calls: [], plugins: [], marketplaces: [], ...state }));
  const config = path.join(dir, "config.json");
  const readState = (): State => JSON.parse(fs.readFileSync(stateFile, "utf8")) as State;
  // CLAUDE_CONFIG_DIR keeps the plugin cache the installer deletes inside the temp dir.
  const claudeDir = path.join(dir, "claude");
  const cache = path.join(claudeDir, "plugins", "cache", "underling");
  const env = {
    ...process.env, UNDERLING_CLAUDE_BIN: fake, FAKE_CLAUDE_STATE: stateFile, UNDERLING_CONFIG: config,
    CLAUDE_CONFIG_DIR: claudeDir,
  };
  const spawn = (input: string | undefined, args: string[], extra: Record<string, string> = {}) =>
    spawnSync(process.execPath, [SCRIPT, "--target", target, "--source", src, ...args], {
      encoding: "utf8",
      input: input ?? "",
      env: { ...env, ...extra },
    });
  /** A plugin entry as `claude plugin list --json` shows it, with its cached copy on disk. */
  const installed = (id: string, version: string) => {
    const installPath = path.join(cache, id.split("@")[0]!, version);
    fs.mkdirSync(installPath, { recursive: true });
    return { id, version, scope: "user", installPath };
  };
  const seed = (patch: Partial<State>) => fs.writeFileSync(stateFile, JSON.stringify({ ...readState(), ...patch }));
  return {
    dir, src, target, config, cache, readState, installed, seed,
    run: (...args: string[]) => spawn(undefined, args),
    ask: (input: string, ...args: string[]) => spawn(input, ["-i", ...args]),
    runEnv: (extra: Record<string, string>, ...args: string[]) => spawn(undefined, args, extra),
  };
}

// The installer asks the settings in plugin.json userConfig order; a test names
// the answers it types and every other question gets Enter. An array answers the
// same question again after a rejected value.
const SETTING_KEYS = Object.keys(
  JSON.parse(fs.readFileSync(path.join(REPO, ".claude-plugin", "plugin.json"), "utf8")).userConfig as object);

function answers(typed: Record<string, string | string[]>, ...after: string[]): string {
  const lines = SETTING_KEYS.flatMap((k) => typed[k] ?? "");
  return [...lines, ...after].map((l) => `${l}\n`).join("");
}

function commands(state: State): string[] {
  return state.calls.map((c) => c.args.join(" "));
}

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("installer: delegation rules (--no-plugin)", () => {
  it("installs into a missing target", () => {
    const t = setup();
    const r = t.run("--no-plugin");
    expect(r.status).toBe(0);
    const content = fs.readFileSync(t.target, "utf8");
    expect(content).toContain(BEGIN);
    expect(content).toContain("rule one");
    expect(content).toContain(END);
  });

  it("appends to an existing target and keeps a backup", () => {
    const t = setup("hello\n");
    expect(t.run("--no-plugin").status).toBe(0);
    expect(fs.readFileSync(t.target, "utf8").startsWith(`hello\n\n${BEGIN}`)).toBe(true);
    expect(fs.readFileSync(t.target + ".bak", "utf8")).toBe("hello\n");
  });

  it("is idempotent", () => {
    const t = setup();
    t.run("--no-plugin");
    const first = fs.readFileSync(t.target, "utf8");
    const r = t.run("--no-plugin");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("unchanged");
    expect(fs.readFileSync(t.target, "utf8")).toBe(first);
  });

  it("replaces the block when the source changes", () => {
    const t = setup();
    t.run("--no-plugin");
    fs.writeFileSync(t.src, "# Rules\n\nrule two\n");
    expect(t.run("--no-plugin").status).toBe(0);
    const content = fs.readFileSync(t.target, "utf8");
    expect(content).toContain("rule two");
    expect(content).not.toContain("rule one");
    expect(content.split(BEGIN).length - 1).toBe(1);
  });

  it("keeps a CRLF target on CRLF line endings", () => {
    const t = setup("hello\r\nworld\r\n");
    expect(t.run("--no-plugin").status).toBe(0);
    const content = fs.readFileSync(t.target, "utf8");
    expect(content).toContain("\r\n");
    expect(content.replace(/\r\n/g, "").includes("\n")).toBe(false);
  });

  it("refuses an unmarked delegation section or a stray end marker with exit 2", () => {
    const t = setup("# Local LLM Delegation (underling)\n");
    const r = t.run("--no-plugin");
    expect(r.status).toBe(2);
    expect(r.stdout).toContain("refused");
    expect(fs.readFileSync(t.target, "utf8")).toBe("# Local LLM Delegation (underling)\n");
    fs.writeFileSync(t.target, `${END}\n`);
    expect(t.run("--no-plugin").status).toBe(2);
  });

  it("uninstalls and leaves the original content behind", () => {
    const t = setup("hello\n");
    t.run("--no-plugin");
    expect(t.run("--no-plugin", "--uninstall").status).toBe(0);
    expect(fs.readFileSync(t.target, "utf8")).toBe("hello\n");
  });

  it("writes nothing on --dry-run", () => {
    const t = setup();
    const r = t.run("--no-plugin", "--dry-run");
    expect(r.status).toBe(0);
    expect(fs.existsSync(t.target)).toBe(false);
  });

  it("skips the rules when the question is declined", () => {
    const t = setup();
    expect(t.ask("n\n", "--no-plugin").status).toBe(0);
    expect(fs.existsSync(t.target)).toBe(false);
  });
});

describe("installer: options", () => {
  it("rejects unknown or conflicting options with exit 1", () => {
    const t = setup();
    expect(t.run("--bogus").status).toBe(1);
    expect(t.run("--github", "--local").status).toBe(1);
    expect(t.run("--scope", "global").status).toBe(1);
    expect(t.run("--no-plugin", "--no-rules").status).toBe(1);
    expect(t.run("--no-plugin", "--model", "m").status).toBe(1);
    expect(t.run("--max-parallel", "0").status).toBe(1);
    expect(t.run("--base-url", "localhost:8000").status).toBe(1);
    expect(t.readState().calls).toHaveLength(0);
  });
});

describe("installer: full flow", () => {
  it("detects the machine, installs the plugin from this folder and lists what it installed", () => {
    const t = setup();
    const r = t.run("--yes");
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/\[ok\] OS +\S/);
    expect(r.stdout).toContain("Claude Code  2.1.339");
    const cmds = commands(t.readState());
    expect(cmds).toContain(`plugin marketplace add ${path.resolve(REPO)}`);
    expect(cmds).toContain("plugin install subagent@underling --scope user");
    expect(r.stdout).toContain("[ok] underling installed");
    expect(r.stdout).toContain("subagent@underling 0.2.0, scope user - installed");
    expect(r.stdout).toMatch(/Provides +Skills \(3\) +underling, delegate, status/);
    expect(r.stdout).toContain("Agents (1)  dispatcher");
    expect(r.stdout).toContain("Always-on:");
    expect(fs.readFileSync(t.target, "utf8")).toContain(BEGIN);
  });

  it("reinstalls an installed plugin instead of updating it, deleting its cached copy and keeping its settings", () => {
    const t = setup();
    const old = t.installed("subagent@underling", "0.3.0");
    t.seed({
      marketplaces: [{ name: "underling", source: "github", repo: "dtbao-embedded-dev/underling" }],
      plugins: [old],
      config: { model: "kept", max_iters: "100", api_key: "secret" },
    });
    const r = t.run("--yes", "--no-rules");
    expect(r.status).toBe(0);
    const cmds = commands(t.readState());
    expect(cmds).toContain("plugin marketplace update underling");
    expect(cmds.some((c) => c.startsWith("plugin update"))).toBe(false);
    const removed = cmds.indexOf("plugin uninstall subagent@underling");
    expect(removed).toBeGreaterThan(-1);
    expect(cmds.indexOf("plugin install subagent@underling --scope user")).toBeGreaterThan(removed);
    // The old version's copy is gone; the fresh install made its own.
    expect(fs.existsSync(old.installPath)).toBe(false);
    expect(r.stdout).toContain(`deleted cache ${path.join(t.cache, "subagent")}`);
    expect(r.stdout).toContain("subagent@underling 0.2.0, scope user - reinstalled");
    // Settings survive the uninstall, except the key Claude Code keeps masked.
    expect(r.stdout).toContain("restored from the previous install: model, max_iters");
    expect(r.stdout).toContain("the previous API key cannot be carried over; pass it with --api-key");
    expect(t.readState().config).toEqual({ model: "kept", max_iters: "100" });
    expect(r.stdout).toContain("GitHub dtbao-embedded-dev/underling");
  });

  it("removes the plugin installed under its pre-v0.4.0 id, its cache and keeps its settings", () => {
    const t = setup();
    const old = t.installed("underling@underling", "0.3.0");
    t.seed({
      marketplaces: [{ name: "underling", source: "github", repo: "dtbao-embedded-dev/underling" }],
      plugins: [old],
      legacyConfig: { base_url: DEAD, max_parallel: "2" },
    });
    const r = t.run("--yes", "--no-rules", "--model", "m");
    expect(r.status).toBe(0);
    const cmds = commands(t.readState());
    const removed = cmds.indexOf("plugin uninstall underling@underling");
    expect(removed).toBeGreaterThan(-1);
    expect(cmds.indexOf("plugin install subagent@underling --scope user")).toBeGreaterThan(removed);
    expect(r.stdout).toContain("uninstalled underling@underling");
    expect(fs.existsSync(path.join(t.cache, "underling"))).toBe(false);
    expect(t.readState().plugins.map((p) => p.id)).toEqual(["subagent@underling"]);
    expect(t.readState().config).toEqual({ base_url: DEAD, max_parallel: "2", model: "m" });
  });

  it("deletes cached copies an earlier uninstall left behind", () => {
    const t = setup();
    const stale = path.join(t.cache, "underling", "0.1.0");
    fs.mkdirSync(stale, { recursive: true });
    const r = t.run("--yes", "--no-rules");
    expect(r.status).toBe(0);
    expect(fs.existsSync(stale)).toBe(false);
    expect(r.stdout).toContain("plugin subagent@underling installed");
  });

  it("leaves other plugins' caches in the same marketplace alone", () => {
    const t = setup();
    const other = path.join(t.cache, "other-plugin", "1.0.0");
    fs.mkdirSync(other, { recursive: true });
    t.seed({ plugins: [t.installed("subagent@underling", "0.3.0")] });
    expect(t.run("--yes", "--no-rules").status).toBe(0);
    expect(fs.existsSync(other)).toBe(true);
  });

  it("refuses to switch an existing marketplace's source when one is asked for explicitly", () => {
    const t = setup(undefined, SOURCE, {
      marketplaces: [{ name: "underling", source: "github", repo: "dtbao-embedded-dev/underling" }],
    });
    const r = t.run("--yes", "--local");
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("claude plugin marketplace remove underling");
  });

  it("adds the GitHub marketplace with --github and honours --scope", () => {
    const t = setup();
    expect(t.run("--yes", "--github", "--scope", "project", "--no-rules").status).toBe(0);
    const cmds = commands(t.readState());
    expect(cmds).toContain("plugin marketplace add dtbao-embedded-dev/underling");
    expect(cmds).toContain("plugin install subagent@underling --scope project");
  });

  it("saves setting flags in the plugin's own settings", () => {
    const t = setup();
    const r = t.run("--yes", "--no-rules", "--base-url", DEAD, "--model", "m", "--max-parallel", "3", "--api-key", "-");
    expect(r.status).toBe(0);
    expect(t.readState().config).toEqual({ base_url: DEAD, model: "m", max_parallel: "3", api_key: "" });
    expect(r.stdout).toContain("unreachable");
    expect(r.stdout).toMatch(/Settings +base_url http:\/\/127\.0\.0\.1:9\/v1, model m, max_parallel 3/);
  });

  it("asks for the settings, offering the config file's values, and saves only what was typed", () => {
    const t = setup();
    fs.writeFileSync(t.config, JSON.stringify({ model: "old", max_parallel: 2 }));
    const r = t.ask(answers({ base_url: DEAD, max_parallel: "8" }, "y"));
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("[old]");
    expect(t.readState().config).toEqual({ base_url: DEAD, max_parallel: "8" });
    expect(r.stdout).toMatch(/Settings +base_url http:\/\/127\.0\.0\.1:9\/v1, model old, max_parallel 8/);
    expect(fs.readFileSync(t.target, "utf8")).toContain(BEGIN);
  });

  it("asks again after an invalid setting", () => {
    const t = setup();
    const r = t.ask(answers({ base_url: ["not-a-url", DEAD], context_tokens: ["zero", ""] }, "n"));
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("expected an http(s) URL");
    expect(r.stdout).toContain("expected a positive integer");
    expect(t.readState().config).toEqual({ base_url: DEAD });
    expect(fs.existsSync(t.target)).toBe(false);
  });

  it("asks every setting, showing the saved value, else the config file's, else the default", () => {
    const t = setup();
    t.seed({ plugins: [t.installed("subagent@underling", "0.3.0")], config: { model: "saved", max_iters: "12", api_key: "k" } });
    fs.writeFileSync(t.config, JSON.stringify({ model: "file", temperature: 0.5, extra_body: { top_k: 20 } }));
    const r = t.ask(answers({}, "n"));
    expect(r.status).toBe(0);
    // Prompts are printed without a newline; the last one proves every question was reached.
    expect(r.stdout).toContain("Usage log file (off disables it) [default ~/.underling/usage.jsonl]: ");
    expect(r.stdout).toContain("Model name [saved]: ");
    expect(r.stdout).toContain("Model/tool round trips per delegation [12]: ");
    expect(r.stdout).toContain("Sampling temperature (0-2) [0.5]: ");
    expect(r.stdout).toContain('Extra request fields (JSON object) [{"top_k":20}]: ');
    expect(r.stdout).toContain("Seconds per delegation [default 1800]: ");
    // The masked key did not survive the reinstall, so it is asked for with no value.
    expect(r.stdout).toContain("the previous API key cannot be carried over; enter it again below");
    expect(r.stdout).toMatch(/ {2}API key: /);
    // Enter everywhere saves the restored values back, and only those.
    expect(t.readState().config).toEqual({ model: "saved", max_iters: "12" });
  });

  it("validates typed settings and clears a saved value with -", () => {
    const t = setup(undefined, SOURCE, { config: { model: "saved" } });
    const r = t.ask(answers({
      model: "-", allow_shell: ["maybe", "off"], extra_body: ["[1]", '{ "top_k": 20 }'], retries: ["11", "0"],
    }, "n"));
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("expected true or false");
    expect(r.stdout).toContain("expected a JSON object");
    expect(r.stdout).toContain("expected an integer from 0 to 10");
    expect(t.readState().config).toEqual({ model: "", allow_shell: "false", extra_body: '{"top_k":20}', retries: "0" });
  });

  it("accepts a flag for every setting", () => {
    const t = setup();
    const r = t.run("--yes", "--no-rules", "--max-iters", "12", "--review-on-finish", "no", "--usage-log", "off");
    expect(r.status).toBe(0);
    expect(t.readState().config).toEqual({ max_iters: "12", review_on_finish: "false", usage_log: "off" });
  });

  it("stops before installing when the Claude Code CLI is missing", () => {
    const t = setup();
    const r = t.runEnv({ UNDERLING_CLAUDE_BIN: path.join(t.dir, "no-such-claude.mjs") }, "--yes");
    expect(r.status).toBe(1);
    expect(r.stdout).toContain("[!!] Claude Code  not found on PATH");
    expect(r.stderr).toContain("--no-plugin");
    expect(fs.existsSync(t.target)).toBe(false);
  });

  it("reports a failing claude command with exit 1", () => {
    const t = setup();
    const r = t.runEnv({ FAKE_CLAUDE_FAIL: "plugin install" }, "--yes");
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("installing the plugin failed");
    expect(fs.existsSync(t.target)).toBe(false);
  });

  it("only prints the changing commands on --dry-run", () => {
    const t = setup();
    const r = t.run("--yes", "--dry-run", "--model", "m");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("dry run: claude plugin install subagent@underling --scope user");
    expect(r.stdout).toContain("dry run: nothing was changed");
    const cmds = commands(t.readState());
    // `plugin configure --json` only reads the saved values, so it may run.
    expect(cmds.some((c) => /^plugin (install|configure|marketplace add)/.test(c) && !c.endsWith("--json"))).toBe(false);
    expect(fs.existsSync(t.target)).toBe(false);
  });

  it("uninstalls the plugin and the rules block", () => {
    const t = setup("hello\n");
    t.run("--yes");
    expect(fs.existsSync(path.join(t.cache, "subagent"))).toBe(true);
    const r = t.run("--yes", "--uninstall");
    expect(r.status).toBe(0);
    expect(t.readState().plugins).toHaveLength(0);
    expect(fs.existsSync(path.join(t.cache, "subagent"))).toBe(false);
    expect(fs.readFileSync(t.target, "utf8")).toBe("hello\n");
    expect(r.stdout).toContain("[ok] underling removed");
  });
});
