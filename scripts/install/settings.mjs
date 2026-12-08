// The plugin's endpoint settings: validation, defaults from the config file,
// the interactive questions and the endpoint check.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { UsageError } from "./errors.mjs";

const PROBE_TIMEOUT_MS = 5000;

// Keys match .claude-plugin/plugin.json userConfig and src/config.ts.
export const SETTINGS = [
  { key: "base_url", flag: "--base-url", prompt: "Endpoint URL (ends in /v1)", kind: "url" },
  { key: "model", flag: "--model", prompt: "Model name", kind: "text" },
  { key: "api_key", flag: "--api-key", prompt: "API key (blank keeps, - removes)", kind: "secret" },
  { key: "context_tokens", flag: "--context-tokens", prompt: "Context window in tokens (blank = ask the server)", kind: "int" },
  { key: "max_parallel", flag: "--max-parallel", prompt: "Max parallel delegations", kind: "int" },
];

/** Validates one value; returns the string to store ("" clears a secret). */
export function parseSetting(setting, raw) {
  const value = raw.trim();
  if (setting.kind === "secret" && value === "-") return "";
  if (setting.kind === "url" && !/^https?:\/\/\S+$/.test(value)) {
    throw new UsageError(`${setting.flag}: expected an http(s) URL, got "${value}"`);
  }
  if (setting.kind === "int" && (!/^\d+$/.test(value) || Number(value) < 1)) {
    throw new UsageError(`${setting.flag}: expected a positive integer, got "${value}"`);
  }
  if (value === "") throw new UsageError(`${setting.flag}: empty value`);
  return value;
}

/** Values in $UNDERLING_CONFIG or ~/.underling/config.json, used only as defaults. */
export function fileDefaults() {
  const file = process.env.UNDERLING_CONFIG?.trim() || path.join(os.homedir(), ".underling", "config.json");
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {}; // missing or broken: there are simply no defaults
  }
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
  const probe = await probeModels(base_url, api_key);
  if (probe.error) {
    console.log(`    endpoint ${base_url}: unreachable (${probe.error}) — saved anyway`);
    return false;
  }
  console.log(`    endpoint ${base_url}: reachable, ${probe.models.length} model(s): ${probe.models.join(", ") || "(none)"}`);
  if (model && !probe.models.includes(model)) console.log(`    warning: model "${model}" is not in that list`);
  return true;
}

function shown(setting, value) {
  if (value === undefined || value === null || value === "") return "";
  return setting.kind === "secret" ? "set" : String(value);
}

/**
 * Asks for each setting, offering the default in brackets; Enter keeps it.
 * Returns only the values the user typed, so untouched ones keep falling
 * back to the config file.
 */
export async function askSettings(prompter, defaults) {
  const typed = {};
  console.log("  Enter keeps the value in [brackets].");
  for (const setting of SETTINGS) {
    const def = shown(setting, defaults[setting.key]);
    for (;;) {
      const answer = await prompter.ask(`  ${setting.prompt}${def ? ` [${def}]` : ""}: `);
      if (answer === null || answer === "") break;
      try {
        typed[setting.key] = parseSetting(setting, answer);
        break;
      } catch (e) {
        if (!(e instanceof UsageError)) throw e;
        console.log(`    ${e.message}`);
      }
    }
    if (setting.key === "api_key") await reportEndpoint({ ...defaults, ...typed });
  }
  return typed;
}
