// underling installer: detects what this machine has, installs the plugin
// through the Claude Code CLI, saves its endpoint settings, installs the
// delegation rules into a CLAUDE.md, then reports what was installed.
// Run with --help for options. Node 20+, no dependencies.
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cacheRootOf, defaultCacheRoot, removeCaches } from "./install/cache.mjs";
import { updateRules } from "./install/claude-md.mjs";
import { Fatal, Refusal, UsageError } from "./install/errors.mjs";
import { detectPlatform, MIN_NODE_MAJOR } from "./install/platform.mjs";
import {
  claudeVersion, configurePlugin, ensureMarketplace, findInstalled, GITHUB_REPO, installPlugin, LEGACY_PLUGIN_ID,
  localMarketplace, MARKETPLACE, PLUGIN_ID, pluginDetails, pluginSettings, uninstallPlugin,
} from "./install/plugin.mjs";
import { openPrompter } from "./install/prompt.mjs";
import {
  askSettings, fileDefaults, parseSetting, reportEndpoint, SAVED_SECRET, savedValues, SETTINGS, settingsUsage,
  shown, storableValues,
} from "./install/settings.mjs";

const REPO_ROOT = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const SCOPES = ["user", "project", "local"];
const USAGE = `usage: install.sh | install.bat [options]
  Detects the machine, installs the plugin, saves its settings, installs the
  delegation rules, then lists what was installed. Asks questions in a terminal.

  plugin
    --github                install from GitHub (${GITHUB_REPO})
    --local                 install from this folder (default when it is a checkout)
    --scope <scope>         user (default), project or local
    --no-plugin             skip the plugin, only handle the rules
  settings (saved in the plugin's own settings; "-" clears a saved value)
${settingsUsage()}
  rules (default target: ~/.claude/CLAUDE.md)
    --project <dir>         install into <dir>/CLAUDE.md
    --target <file>         install into this file
    --source <file>         rules file (default: templates/CLAUDE_UNDERLING.md)
    --no-rules              leave CLAUDE.md alone
  --uninstall               remove the plugin and the rules block
  --dry-run                 show what would change, change nothing
  -y, --yes                 ask nothing, use flags and defaults
  -i, --interactive         ask even when input is piped
  -h, --help                this text`;

function parseArgs(argv) {
  const opts = {
    uninstall: false, dryRun: false, help: false, interactive: false, yes: false,
    rules: true, plugin: true, github: false, local: false, scope: "user", settings: {},
  };
  const valueOf = (i, arg) => {
    const value = argv[i + 1];
    if (value === undefined || (value.startsWith("--") && value !== "-")) throw new UsageError(`missing value for ${arg}`);
    return value;
  };
  let targetOpt;
  let projectOpt;
  let sourceOpt;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const setting = SETTINGS.find((s) => s.flag === arg);
    if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--uninstall") opts.uninstall = true;
    else if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--interactive" || arg === "-i") opts.interactive = true;
    else if (arg === "--yes" || arg === "-y") opts.yes = true;
    else if (arg === "--no-rules") opts.rules = false;
    else if (arg === "--no-plugin") opts.plugin = false;
    else if (arg === "--github") opts.github = true;
    else if (arg === "--local") opts.local = true;
    else if (arg === "--scope") opts.scope = valueOf(i++, arg);
    else if (arg === "--project") projectOpt = valueOf(i++, arg);
    else if (arg === "--target") targetOpt = valueOf(i++, arg);
    else if (arg === "--source") sourceOpt = valueOf(i++, arg);
    else if (setting) opts.settings[setting.key] = parseSetting(setting, valueOf(i++, arg));
    else throw new UsageError(`unknown option: ${arg}`);
  }

  if (opts.github && opts.local) throw new UsageError("--github and --local exclude each other");
  if (!SCOPES.includes(opts.scope)) throw new UsageError(`--scope must be one of ${SCOPES.join(", ")}`);
  if (!opts.plugin && Object.keys(opts.settings).length > 0) throw new UsageError("settings flags need the plugin step; drop --no-plugin");
  if (!opts.plugin && !opts.rules) throw new UsageError("--no-plugin and --no-rules leave nothing to do");
  opts.target = path.resolve(
    targetOpt ?? (projectOpt ? path.join(projectOpt, "CLAUDE.md") : path.join(os.homedir(), ".claude", "CLAUDE.md")),
  );
  opts.source = path.resolve(sourceOpt ?? path.join(REPO_ROOT, "templates", "CLAUDE_UNDERLING.md"));
  return opts;
}

function makeStepper(titles) {
  let n = 0;
  return () => console.log(`\n[${++n}/${titles.length}] ${titles[n - 1]}`);
}

function row(mark, label, text) {
  console.log(`  [${mark}] ${label.padEnd(12)} ${text}`);
}

function detect(opts) {
  const machine = detectPlatform();
  machine.claude = claudeVersion();
  machine.installed = machine.claude ? findInstalled() : null;

  row("ok", "OS", `${machine.os} (${machine.arch}), shell ${machine.shell}`);
  row(machine.nodeOk ? "ok" : "!!", "Node.js", machine.nodeOk ? machine.node : `${machine.node} - ${MIN_NODE_MAJOR}+ is required`);
  row(machine.claude ? "ok" : "!!", "Claude Code", machine.claude ?? "not found on PATH");
  row(machine.git ? "ok" : "!!", "git", machine.git ?? "not found (optional)");
  if (machine.windows) {
    row(machine.gitBash ? "ok" : "!!", "Git Bash", machine.gitBash ?? "not found - the subagent's shell tool needs it (or set shell_path)");
  }
  if (machine.claude) {
    const p = machine.installed;
    row(p ? "ok" : "--", "subagent", p ? `installed ${p.version}, scope ${p.scope}${p.enabled === false ? ", disabled" : ""}` : "not installed");
  }

  if (!machine.nodeOk) throw new Fatal(`Node.js ${MIN_NODE_MAJOR}+ is required, found ${machine.node}`);
  if (opts.plugin && !machine.claude) {
    throw new Fatal("Claude Code CLI not found on PATH; install Claude Code first (https://claude.com/claude-code), or rerun with --no-plugin");
  }
  return machine;
}

function marketplaceWanted(opts) {
  const local = localMarketplace(REPO_ROOT);
  if (opts.local && !local) throw new UsageError(`--local: ${REPO_ROOT} is not a plugin marketplace`);
  return opts.github || !local ? { kind: "github", repo: GITHUB_REPO } : { kind: "directory", path: local };
}

/**
 * Uninstalls every earlier install (this id and the pre-v0.4.0 one) and deletes
 * their cached copies, keeping the settings each had saved: an uninstall drops them.
 */
function removePrevious(dryRun) {
  const removed = [];
  let saved = {};
  const roots = [defaultCacheRoot(MARKETPLACE)];
  for (const id of [LEGACY_PLUGIN_ID, PLUGIN_ID]) {
    const entry = findInstalled(id);
    if (!entry) continue;
    saved = { ...saved, ...savedValues(pluginSettings(id)) };
    roots.push(cacheRootOf(entry.installPath));
    uninstallPlugin(id, dryRun);
    removed.push(id);
  }
  return { removed, saved, caches: removeCaches(roots, dryRun) };
}

function reportRemoved(previous) {
  for (const id of previous.removed) console.log(`  uninstalled ${id}`);
  for (const dir of previous.caches) console.log(`  deleted cache ${dir}`);
}

async function settingsStep(opts, prompter, restored) {
  // Claude Code keeps an API key masked, so the old one cannot be saved again.
  const keyLost = restored.api_key === SAVED_SECRET && opts.settings.api_key === undefined;
  const kept = storableValues(restored);
  if (Object.keys(kept).length) console.log(`  restored from the previous install: ${Object.keys(kept).join(", ")}`);
  if (keyLost) {
    console.log(`  the previous API key cannot be carried over; ${prompter ? "enter it again below" : "pass it with --api-key"}`);
  }
  // What the server will see: the restored values over the config file. Flag
  // values go on top, so a scripted value can still be reviewed.
  const before = { ...fileDefaults(), ...kept };
  const current = { ...before, ...opts.settings };
  const typed = prompter ? { ...opts.settings, ...(await askSettings(prompter, current)) } : { ...opts.settings };
  if (!prompter && typed.base_url) await reportEndpoint({ ...current, ...typed });
  const toSave = { ...kept, ...typed };
  configurePlugin(toSave, opts.dryRun);
  const saved = Object.keys(toSave);
  console.log(saved.length ? `  saved in the plugin: ${saved.join(", ")}` : "  nothing saved; the plugin falls back to the config file and defaults");
  return { typed: toSave, effective: { ...before, ...typed } };
}

async function rulesStep(opts, prompter, remove) {
  const question = remove ? `  Remove the delegation rules from ${opts.target}?` : `  Install the delegation rules into ${opts.target}?`;
  if (prompter && !(await prompter.yes(question))) return { status: "skipped", file: opts.target };
  try {
    const r = updateRules({ target: opts.target, source: opts.source, remove, dryRun: opts.dryRun });
    console.log(`  ${r.status}: ${r.file}${r.backup ? ` (backup: ${r.backup})` : ""}`);
    return r;
  } catch (e) {
    if (!(e instanceof Refusal)) throw e;
    console.log(`  refused: ${e.message}`);
    return { status: "refused", file: opts.target, reason: e.message };
  }
}

function describeSettings(settings) {
  return SETTINGS.filter((s) => shown(s, settings.effective[s.key]) !== "")
    .map((s) => `${s.key} ${shown(s, settings.effective[s.key])}`)
    .join(", ") || "(none - set base_url and model before delegating)";
}

function printSummary(result, opts) {
  const verb = opts.uninstall ? "removed" : "installed";
  const refused = result.rules?.status === "refused";
  console.log(`\n${refused ? "[!!]" : "[ok]"} underling ${verb}${refused ? ", but a step was refused" : ""}${opts.dryRun ? " (dry run: nothing was changed)" : ""}`);
  const line = (label, text) => console.log(`  ${label.padEnd(10)}${text}`);

  if (result.plugin) {
    const p = result.plugin;
    const id = p.version ? `${PLUGIN_ID} ${p.version}` : PLUGIN_ID;
    line("Plugin", opts.uninstall ? `${id} - ${p.action}` : `${id}, scope ${opts.scope} - ${p.action}`);
    if (p.source) line("Source", p.source);
    if (p.details) {
      p.details.inventory.forEach((item, i) => line(i === 0 ? "Provides" : "", item));
      if (p.details.cost) line("Cost", p.details.cost);
    }
  }
  if (result.settings) line("Settings", describeSettings(result.settings));
  if (result.rules) {
    const r = result.rules;
    line("Rules", `${r.file} - ${r.status}${r.backup ? ` (backup: ${r.backup})` : ""}${r.reason ? `: ${r.reason}` : ""}`);
  }
  if (!opts.uninstall && result.plugin && !opts.dryRun) {
    // /reload-plugins rereads skills and the manifest but keeps a running MCP server.
    console.log("\nNext: restart Claude Code, or reconnect the server with /mcp → plugin:subagent:local → Reconnect");
    console.log("      (/reload-plugins does not restart it), then run /subagent:status");
  }
}

async function install(opts, prompter, step) {
  const result = {};
  if (opts.plugin) {
    step();
    const market = ensureMarketplace(marketplaceWanted(opts), opts.github || opts.local, opts.dryRun);
    console.log(`  marketplace "underling" ${market.action}: ${market.source}`);
    // Reinstall rather than update, so the cached copy always matches the source.
    const previous = removePrevious(opts.dryRun);
    reportRemoved(previous);
    installPlugin(opts.scope, opts.dryRun);
    const action = previous.removed.length ? "reinstalled" : "installed";
    console.log(`  plugin ${PLUGIN_ID} ${action}`);
    result.plugin = { action, source: market.source };

    step();
    result.settings = await settingsStep(opts, prompter, previous.saved);
    if (!opts.dryRun) {
      result.plugin.version = findInstalled()?.version;
      result.plugin.details = pluginDetails();
    }
  }
  if (opts.rules) {
    step();
    result.rules = await rulesStep(opts, prompter, false);
  }
  return result;
}

async function uninstall(opts, prompter, step) {
  const result = {};
  if (opts.plugin) {
    step();
    const previous = removePrevious(opts.dryRun);
    if (previous.removed.length === 0) console.log(`  plugin ${PLUGIN_ID}: not installed`);
    reportRemoved(previous);
    result.plugin = { action: previous.removed.length ? "removed" : "not installed" };
  }
  if (opts.rules) {
    step();
    result.rules = await rulesStep(opts, prompter, true);
  }
  return result;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(USAGE);
    return 0;
  }
  const titles = ["Detecting this machine"];
  if (opts.plugin) titles.push(opts.uninstall ? "Removing the plugin" : "Installing the plugin");
  if (opts.plugin && !opts.uninstall) titles.push("Plugin settings");
  if (opts.rules) titles.push(opts.uninstall ? "Removing the delegation rules" : "Delegation rules for CLAUDE.md");
  const step = makeStepper(titles);

  console.log(`underling installer${opts.dryRun ? " (dry run)" : ""}`);
  step();
  detect(opts);

  const ask = opts.interactive || (!opts.yes && process.stdin.isTTY);
  const prompter = ask ? openPrompter() : null;
  try {
    const result = opts.uninstall ? await uninstall(opts, prompter, step) : await install(opts, prompter, step);
    printSummary(result, opts);
    return result.rules?.status === "refused" ? 2 : 0;
  } finally {
    prompter?.close();
  }
}

function exitCodeFor(err) {
  if (err instanceof Refusal) return 2;
  if (err instanceof UsageError || err instanceof Fatal) return 1;
  console.error(err.stack);
  return 1;
}

// exitCode, not exit(): stdout to a pipe is asynchronous on POSIX, and exit() would cut it off.
main().then(
  (code) => {
    process.exitCode = code;
  },
  (err) => {
    console.error(`\nerror: ${err.message}`);
    if (err instanceof UsageError) console.error(USAGE);
    process.exitCode = exitCodeFor(err);
  },
);
