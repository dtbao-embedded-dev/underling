// The plugin's settings: validation, the values already saved, the interactive
// questions and the endpoint check.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { UsageError } from "./errors.mjs";

const PROBE_TIMEOUT_MS = 5000;

/** Stands for a sensitive value the plugin has saved but will not show. */
export const SAVED_SECRET = Symbol("saved secret");

// Every key of src/config.ts, in the order asked and in the order of
// .claude-plugin/plugin.json userConfig. `def` is what the server uses when the
// key is unset; it is shown only, never saved.
export const SETTINGS = [
  { key: "base_url", prompt: "Endpoint URL (ends in /v1)", kind: "url", def: "http://localhost:11434/v1" },
  { key: "model", prompt: "Model name", kind: "text", def: "" },
  { key: "api_key", prompt: "API key", kind: "secret", def: "" },
  { key: "profile", prompt: "Profile applied when a call names none", kind: "text", def: "" },
  { key: "context_tokens", prompt: "Context window in tokens", kind: "int", def: "from the server, else 32768" },
  { key: "max_output_tokens", prompt: "Max output tokens per model call", kind: "int", def: "4096" },
  { key: "temperature", prompt: "Sampling temperature (0-2)", kind: "temperature", def: "0.2" },
  { key: "extra_body", prompt: "Extra request fields (JSON object)", kind: "json", def: "{}" },
  { key: "max_parallel", prompt: "Max parallel delegations", kind: "int", def: "4" },
  { key: "max_iters", prompt: "Model/tool round trips per delegation", kind: "int", def: "30" },
  { key: "request_timeout", prompt: "Seconds per model call", kind: "int", def: "300" },
  { key: "retries", prompt: "Retries on network errors, 429 and 5xx (0-10)", kind: "retries", def: "2" },
  { key: "task_timeout", prompt: "Seconds per delegation", kind: "int", def: "1800" },
  { key: "review_on_finish", prompt: "Subagent reviews its work before finishing (true/false)", kind: "bool", def: "true" },
  { key: "max_failures", prompt: "Failed attempts before a task is escalated", kind: "int", def: "3" },
  { key: "allow_shell", prompt: "Give the subagent a shell tool (true/false)", kind: "bool", def: "true" },
  { key: "shell_path", prompt: "Shell for the shell tool", kind: "text", def: "Git Bash on Windows, else bash" },
  { key: "shell_timeout", prompt: "Seconds per shell command", kind: "int", def: "120" },
  { key: "tool_result_cap", prompt: "Characters of a tool result fed back to the model", kind: "int", def: "12000" },
  { key: "log_file", prompt: "Diagnostics log file", kind: "text", def: "stderr only" },
  { key: "usage_log", prompt: "Usage log file (off disables it)", kind: "text", def: "~/.underling/usage.jsonl" },
].map((s) => ({ ...s, flag: `--${s.key.replace(/_/g, "-")}` }));

const VALUE_HINT = { url: "url", int: "n", retries: "n", temperature: "t", bool: "true|false", json: "json", secret: "key", text: "value" };

/** One --help line per setting: flag, value hint, prompt and the server default. */
export function settingsUsage() {
  return SETTINGS.map((s) => {
    const flag = `${s.flag} <${VALUE_HINT[s.kind]}>`;
    return `    ${flag.padEnd(33)}${s.prompt}${s.def ? ` (default ${s.def})` : ""}`;
  }).join("\n");
}

const BOOL = { true: "true", yes: "true", on: "true", 1: "true", false: "false", no: "false", off: "false", 0: "false" };

/** Validates one value; returns the string to store ("-" gives "", which clears it). */
export function parseSetting(setting, raw) {
  const value = raw.trim();
  const bad = (expected) => new UsageError(`${setting.flag}: expected ${expected}, got "${value}"`);
  if (value === "-") return "";
  if (value === "") throw new UsageError(`${setting.flag}: empty value`);
  switch (setting.kind) {
    case "url":
      if (!/^https?:\/\/\S+$/.test(value)) throw bad("an http(s) URL");
      return value;
    case "int":
      if (!/^\d+$/.test(value) || Number(value) < 1) throw bad("a positive integer");
      return value;
    case "retries":
      if (!/^\d+$/.test(value) || Number(value) > 10) throw bad("an integer from 0 to 10");
      return value;
    case "temperature": {
      const n = Number(value);
      if (!Number.isFinite(n) || n < 0 || n > 2) throw bad("a number from 0 to 2");
      return value;
    }
    case "bool": {
      const v = BOOL[value.toLowerCase()];
      if (!v) throw bad("true or false");
      return v;
    }
    case "json": {
      let parsed;
      try {
        parsed = JSON.parse(value);
      } catch {
        throw bad("a JSON object");
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw bad("a JSON object");
      return JSON.stringify(parsed); // one line, as the plugin settings require
    }
    default:
      return value;
  }
}

/** Values in $UNDERLING_CONFIG or ~/.underling/config.json, the fallback below the plugin's own. */
export function fileDefaults() {
  const file = process.env.UNDERLING_CONFIG?.trim() || path.join(os.homedir(), ".underling", "config.json");
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {}; // missing or broken: there are simply no defaults
  }
}

/**
 * The plugin's saved values from `claude plugin configure --json` output, keeping
 * only configured keys. A sensitive value comes back masked, so it is SAVED_SECRET.
 */
export function savedValues(report) {
  const out = {};
  if (!report || typeof report !== "object") return out;
  const inputs = report.inputs ?? {};
  for (const key of Array.isArray(report.configured) ? report.configured : []) {
    const value = inputs[key];
    if (report.schema?.[key]?.sensitive) out[key] = SAVED_SECRET;
    else if (value !== undefined && value !== null && value !== "") out[key] = value;
  }
  return out;
}

// Lists the endpoint's models; never throws.
async function probeModels(baseUrl, apiKey) {
  try {
    const res = await fetch(baseUrl.replace(/\/+$/, "") + "/models", {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    if (!res.ok) return { error: `HTTP ${res.status}` };
    const body = await res.json();
    return { models: Array.isArray(body?.data) ? body.data.map((m) => String(m.id)) : [] };
  } catch (e) {
    return { error: e?.name === "TimeoutError" ? "timed out" : (e?.cause?.code ?? e.message) };
  }
}

/** Prints whether base_url answers and lists model; returns true when reachable. */
export async function reportEndpoint({ base_url, model, api_key }) {
  if (!base_url) return false;
  // A saved key the CLI keeps masked cannot be sent, so the probe goes without one.
  const probe = await probeModels(base_url, typeof api_key === "string" ? api_key : undefined);
  if (probe.error) {
    console.log(`    endpoint ${base_url}: unreachable (${probe.error}) — saved anyway`);
    return false;
  }
  console.log(`    endpoint ${base_url}: reachable, ${probe.models.length} model(s): ${probe.models.join(", ") || "(none)"}`);
  if (model && !probe.models.includes(model)) console.log(`    warning: model "${model}" is not in that list`);
  return true;
}

/**
 * Saved values in the form `claude plugin configure --values-stdin` takes:
 * single-line strings. A masked secret cannot be carried over and is left out.
 */
export function storableValues(values) {
  const out = {};
  for (const [key, value] of Object.entries(values)) {
    if (value === SAVED_SECRET || value === undefined || value === null) continue;
    out[key] = typeof value === "object" ? JSON.stringify(value) : String(value);
  }
  return out;
}

/** "set" for a secret, a JSON object on one line, else the value as text. */
export function shown(setting, value) {
  if (value === undefined || value === null || value === "") return "";
  if (setting.kind === "secret") return "set";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/** The bracket after a question: the current value, else the server default. */
function bracket(setting, current) {
  const value = shown(setting, current);
  if (value) return ` [${value}]`;
  return setting.def ? ` [default ${setting.def}]` : "";
}

/**
 * Asks for every setting, showing the current value (else the default) in
 * brackets; Enter keeps it, "-" clears a saved one. Returns only what the user
 * typed, so untouched keys keep their saved value or keep falling back.
 */
export async function askSettings(prompter, current) {
  const typed = {};
  console.log("  Enter keeps the value in [brackets]; - clears a saved value so the default applies.");
  for (const setting of SETTINGS) {
    for (;;) {
      const answer = await prompter.ask(`  ${setting.prompt}${bracket(setting, current[setting.key])}: `);
      if (answer === null || answer === "") break;
      try {
        typed[setting.key] = parseSetting(setting, answer);
        break;
      } catch (e) {
        if (!(e instanceof UsageError)) throw e;
        console.log(`    ${e.message}`);
      }
    }
    if (setting.key === "api_key") await reportEndpoint({ ...current, ...typed });
  }
  return typed;
}
