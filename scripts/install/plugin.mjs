// Installs the plugin through the Claude Code CLI (`claude plugin ...`), so
// Claude Code's own settings files are never edited by hand.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { Fatal, Refusal } from "./errors.mjs";

export const MARKETPLACE = "underling";
export const PLUGIN_ID = "subagent@underling";
// Releases before v0.4.0 installed the plugin as "underling", which Claude Code
// showed as "Plugin Underling Underling"; it is removed so the two never run side by side.
export const LEGACY_PLUGIN_ID = "underling@underling";
export const GITHUB_REPO = "dtbao-embedded-dev/underling";

// UNDERLING_CLAUDE_BIN overrides the CLI; a .js/.mjs path runs under this Node
// (the tests use that to stand in a fake CLI).
function claudeCommand() {
  const bin = process.env.UNDERLING_CLAUDE_BIN?.trim() || "claude";
  return /\.m?js$/i.test(bin) ? { cmd: process.execPath, pre: [bin] } : { cmd: bin, pre: [] };
}

function quote(arg) {
  return /[\s"]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg;
}

/**
 * Runs `claude <args>`. A mutating call under dryRun is only printed.
 * Returns { status, stdout, stderr }; status is null when claude is missing.
 */
export function runClaude(args, { input, mutating = false, dryRun = false } = {}) {
  if (mutating && dryRun) {
    console.log(`  dry run: claude ${args.map(quote).join(" ")}${input ? " <<< " + input : ""}`);
    return { status: 0, stdout: "", stderr: "" };
  }
  const { cmd, pre } = claudeCommand();
  let r = spawnSync(cmd, [...pre, ...args], { encoding: "utf8", input });
  // An npm-installed CLI on Windows is claude.cmd, which only a shell can start.
  if (r.error?.code === "ENOENT" && process.platform === "win32" && pre.length === 0) {
    r = spawnSync([cmd, ...args].map(quote).join(" "), { encoding: "utf8", input, shell: true });
    if (r.status === 9009 || /not recognized/i.test(r.stderr ?? "")) return { status: null, stdout: "", stderr: "" };
  }
  if (r.error) return { status: null, stdout: "", stderr: String(r.error.message) };
  return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

function mustRun(args, what, opts) {
  const r = runClaude(args, opts);
  if (r.status !== 0) {
    const detail = (r.stderr || r.stdout).trim().split("\n").slice(-3).join(" ");
    throw new Fatal(`${what} failed: claude ${args.join(" ")}${detail ? ` — ${detail}` : ""}`);
  }
  return r;
}

function readJson(r, what) {
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new Fatal(`${what}: unexpected output from claude`);
  }
}

/** The CLI version string, or null when Claude Code is not on PATH. */
export function claudeVersion() {
  const r = runClaude(["--version"]);
  return r.status === 0 ? /(\d+\.\d+\.\d+)/.exec(r.stdout)?.[1] ?? r.stdout.trim() : null;
}

/** The installed entry with this id from `claude plugin list --json`, or null. */
export function findInstalled(id = PLUGIN_ID) {
  const list = readJson(mustRun(["plugin", "list", "--json"], "listing plugins"), "listing plugins");
  return Array.isArray(list) ? list.find((p) => p.id === id) ?? null : null;
}

/** Uninstalls the plugin under its pre-v0.4.0 id. Returns "removed" or "absent". */
export function removeLegacyPlugin(dryRun) {
  if (!findInstalled(LEGACY_PLUGIN_ID)) return "absent";
  mustRun(["plugin", "uninstall", LEGACY_PLUGIN_ID], "removing the old underling plugin", { mutating: true, dryRun });
  return "removed";
}

function describeSource(m) {
  return m.source === "github" ? `GitHub ${m.repo}` : m.source === "directory" ? `folder ${m.path}` : `${m.source} ${m.url ?? m.repo ?? m.path ?? ""}`.trim();
}

/**
 * Makes sure the "underling" marketplace exists and is current.
 * want is { kind: "directory", path } or { kind: "github", repo }; explicit
 * says the user picked it, so a marketplace pointing elsewhere is refused
 * instead of silently reused. Returns a one-line description of the source.
 */
export function ensureMarketplace(want, explicit, dryRun) {
  const list = readJson(mustRun(["plugin", "marketplace", "list", "--json"], "listing marketplaces"), "listing marketplaces");
  const existing = Array.isArray(list) ? list.find((m) => m.name === MARKETPLACE) : undefined;
  if (existing) {
    const same = want.kind === "github"
      ? existing.source === "github" && existing.repo === want.repo
      : existing.source === "directory" && path.resolve(existing.path ?? "") === path.resolve(want.path);
    if (!same && explicit) {
      throw new Refusal(
        `marketplace "${MARKETPLACE}" already points to ${describeSource(existing)}; run "claude plugin marketplace remove ${MARKETPLACE}" first to switch`,
      );
    }
    mustRun(["plugin", "marketplace", "update", MARKETPLACE], "updating the marketplace", { mutating: true, dryRun });
    return { source: describeSource(existing), action: "updated" };
  }
  const arg = want.kind === "github" ? want.repo : want.path;
  mustRun(["plugin", "marketplace", "add", arg], "adding the marketplace", { mutating: true, dryRun });
  return { source: describeSource(want.kind === "github" ? { source: "github", repo: want.repo } : { source: "directory", path: want.path }), action: "added" };
}

/** Installs the plugin, or updates it when already installed. Returns the action taken. */
export function installPlugin(scope, dryRun) {
  if (findInstalled()) {
    mustRun(["plugin", "update", PLUGIN_ID], "updating the plugin", { mutating: true, dryRun });
    return "updated";
  }
  mustRun(["plugin", "install", PLUGIN_ID, "--scope", scope], "installing the plugin", { mutating: true, dryRun });
  return "installed";
}

/** Stores userConfig values (strings; "" clears) in the plugin's own settings. */
export function configurePlugin(values, dryRun) {
  if (Object.keys(values).length === 0) return;
  mustRun(["plugin", "configure", PLUGIN_ID, "--values-stdin"], "saving the plugin settings", {
    input: JSON.stringify(values),
    mutating: true,
    dryRun,
  });
}

/**
 * `claude plugin configure <id> --json`: the options schema and the saved values,
 * or null when the CLI cannot report them (plugin not installed, older CLI).
 */
export function pluginSettings() {
  const r = runClaude(["plugin", "configure", PLUGIN_ID, "--json"]);
  if (r.status !== 0) return null;
  try {
    return JSON.parse(r.stdout);
  } catch {
    return null;
  }
}

export function uninstallPlugin(dryRun) {
  if (!findInstalled()) return "absent";
  mustRun(["plugin", "uninstall", PLUGIN_ID], "uninstalling the plugin", { mutating: true, dryRun });
  return "removed";
}

/**
 * The "Component inventory" and always-on cost lines of `claude plugin details`,
 * or null when the CLI cannot show them (e.g. under --dry-run before install).
 */
export function pluginDetails() {
  const r = runClaude(["plugin", "details", PLUGIN_ID]);
  if (r.status !== 0) return null;
  const lines = r.stdout.split(/\r?\n/);
  const start = lines.findIndex((l) => /^Component inventory/.test(l));
  if (start === -1) return null;
  const inventory = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.trim()) break;
    inventory.push(line.trim());
  }
  const cost = lines.find((l) => /Always-on:/.test(l))?.trim();
  return { inventory, cost };
}

/** This checkout, when it is a plugin marketplace (it is, unless files were removed). */
export function localMarketplace(repoRoot) {
  return fs.existsSync(path.join(repoRoot, ".claude-plugin", "marketplace.json")) ? repoRoot : null;
}
