/**
 * Configuration: defaults < config file < UNDERLING_* environment < selected
 * profile < per-call arguments. Every layer is validated; an invalid value is
 * reported with the snake_case key the user actually wrote.
 */
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

export class ConfigError extends Error {
  override name = "ConfigError";
}

/** Fields a profile may override. */
export type ModelSettings = {
  baseUrl: string;
  apiKey: string | undefined;
  model: string | undefined;
  contextTokens: number | undefined;
  maxOutputTokens: number;
  temperature: number;
  extraBody: Record<string, unknown>;
};

export type Config = ModelSettings & {
  maxParallel: number;
  maxIters: number;
  requestTimeoutSec: number;
  retries: number;
  taskTimeoutSec: number;
  allowShell: boolean;
  /** Send the first finish back with the task and the changes, so the model checks its work. */
  reviewOnFinish: boolean;
  shellPath: string | undefined;
  shellTimeoutSec: number;
  toolResultCap: number;
  logFile: string | undefined;
  /** JSONL usage ledger; undefined when off. */
  usageLog: string | undefined;
  /** Failed attempts on one task before it is handed back to the caller. */
  maxFailures: number;
  profiles: Record<string, Partial<ModelSettings>>;
  profile: string | undefined;
  configPath: string | undefined;
};

export const DEFAULTS: Config = {
  baseUrl: "http://localhost:11434/v1",
  apiKey: undefined,
  model: undefined,
  contextTokens: undefined,
  maxOutputTokens: 4096,
  temperature: 0.2,
  extraBody: {},
  maxParallel: 4,
  maxIters: 30,
  requestTimeoutSec: 300,
  retries: 2,
  taskTimeoutSec: 1800,
  allowShell: true,
  reviewOnFinish: true,
  shellPath: undefined,
  shellTimeoutSec: 120,
  toolResultCap: 12000,
  logFile: undefined,
  usageLog: undefined,
  maxFailures: 3,
  profiles: {},
  profile: undefined,
  configPath: undefined,
};

// snake_case key (file / env suffix) -> camelCase field, with its schema.
const posInt = z.number().int().positive();
const SCALARS = {
  base_url: ["baseUrl", z.string().url()],
  api_key: ["apiKey", z.string()],
  model: ["model", z.string().min(1)],
  context_tokens: ["contextTokens", posInt],
  max_output_tokens: ["maxOutputTokens", posInt],
  temperature: ["temperature", z.number().min(0).max(2)],
  extra_body: ["extraBody", z.record(z.string(), z.unknown())],
  max_parallel: ["maxParallel", posInt],
  max_iters: ["maxIters", posInt],
  request_timeout: ["requestTimeoutSec", posInt],
  retries: ["retries", z.number().int().min(0).max(10)],
  task_timeout: ["taskTimeoutSec", posInt],
  allow_shell: ["allowShell", z.boolean()],
  review_on_finish: ["reviewOnFinish", z.boolean()],
  shell_path: ["shellPath", z.string().min(1)],
  shell_timeout: ["shellTimeoutSec", posInt],
  tool_result_cap: ["toolResultCap", posInt],
  log_file: ["logFile", z.string().min(1)],
  usage_log: ["usageLog", z.string().min(1)],
  max_failures: ["maxFailures", posInt],
  profile: ["profile", z.string().min(1)],
} as const satisfies Record<string, readonly [keyof Config, z.ZodType]>;

type ScalarKey = keyof typeof SCALARS;

/** Every key a config file or an UNDERLING_<KEY> variable may set, besides `profiles`. */
export const CONFIG_KEYS: readonly string[] = Object.keys(SCALARS);
const PROFILE_KEYS = [
  "base_url", "api_key", "model", "context_tokens", "max_output_tokens", "temperature", "extra_body",
] as const satisfies readonly ScalarKey[];

const NUMBER_KEYS = new Set<ScalarKey>([
  "context_tokens", "max_output_tokens", "temperature", "max_parallel", "max_iters",
  "request_timeout", "retries", "task_timeout", "shell_timeout", "tool_result_cap", "max_failures",
]);

const BOOLEAN_KEYS = new Set<ScalarKey>(["allow_shell", "review_on_finish"]);

function check(key: string, schema: z.ZodType, value: unknown, where: string): unknown {
  const r = schema.safeParse(value);
  if (!r.success) {
    const why = r.error.issues[0]?.message ?? "invalid value";
    throw new ConfigError(`${where}: ${key} — ${why} (got ${JSON.stringify(value)})`);
  }
  return r.data;
}

/** Validate a flat snake_case object into camelCase fields. */
function layerFromObject(
  obj: Record<string, unknown>,
  allowed: readonly ScalarKey[],
  where: string,
): Partial<Config> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (!(allowed as readonly string[]).includes(key)) {
      throw new ConfigError(`${where}: unknown key ${key}`);
    }
    const [field, schema] = SCALARS[key as ScalarKey];
    out[field] = check(key, schema, value, where);
  }
  return out as Partial<Config>;
}

function parseEnvValue(key: ScalarKey, raw: string): unknown {
  if (key === "extra_body") {
    try {
      return JSON.parse(raw);
    } catch {
      throw new ConfigError(`environment: extra_body — not valid JSON`);
    }
  }
  if (BOOLEAN_KEYS.has(key)) {
    const v = raw.toLowerCase();
    if (["1", "true", "yes", "on"].includes(v)) return true;
    if (["0", "false", "no", "off"].includes(v)) return false;
    return raw;
  }
  if (NUMBER_KEYS.has(key)) {
    const n = Number(raw);
    return Number.isFinite(n) ? n : raw;
  }
  return raw;
}

function layerFromEnv(env: Record<string, string | undefined>): Partial<Config> {
  const obj: Record<string, unknown> = {};
  for (const key of Object.keys(SCALARS) as ScalarKey[]) {
    const raw = env[`UNDERLING_${key.toUpperCase()}`];
    // Plugin user settings left blank arrive as empty strings, or possibly as the
    // unsubstituted `${user_config.x}` placeholder: both mean unset.
    if (raw === undefined || raw.trim() === "" || /^\$\{user_config\.[^}]*\}$/.test(raw.trim())) continue;
    obj[key] = parseEnvValue(key, raw.trim());
  }
  return layerFromObject(obj, Object.keys(SCALARS) as ScalarKey[], "environment");
}

function layerFromFile(file: Record<string, unknown>, where: string): Partial<Config> {
  const { profiles, ...rest } = file;
  const layer = layerFromObject(rest, Object.keys(SCALARS) as ScalarKey[], where);
  if (profiles !== undefined) {
    if (!profiles || typeof profiles !== "object" || Array.isArray(profiles)) {
      throw new ConfigError(`${where}: profiles — must be an object of named profiles`);
    }
    const out: Record<string, Partial<ModelSettings>> = {};
    for (const [name, body] of Object.entries(profiles as Record<string, unknown>)) {
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw new ConfigError(`${where}: profiles.${name} — must be an object`);
      }
      out[name] = layerFromObject(body as Record<string, unknown>, PROFILE_KEYS, `${where} profiles.${name}`);
    }
    layer.profiles = out;
  }
  return layer;
}

/** Pure merge of the static layers. The profile is applied later by applyCall. */
export function resolveConfig(input: {
  file: Record<string, unknown> | undefined;
  env: Record<string, string | undefined>;
  configPath?: string;
  /** Home directory for the default usage log; without it the log stays off unless set. */
  home?: string;
}): Config {
  const fileLayer = input.file ? layerFromFile(input.file, input.configPath ?? "config file") : {};
  const envLayer = layerFromEnv(input.env);
  const cfg: Config = { ...DEFAULTS, ...fileLayer, ...envLayer, configPath: input.configPath };
  return { ...cfg, usageLog: usageLogPath(cfg.usageLog, input.home) };
}

/** `off` disables the ledger; unset means ~/.underling/usage.jsonl. */
function usageLogPath(value: string | undefined, home: string | undefined): string | undefined {
  if (value?.toLowerCase() === "off") return undefined;
  if (value !== undefined) return value;
  return home ? join(home, ".underling", "usage.jsonl") : undefined;
}

/** Per-call options a delegate request may carry. */
export type CallOverrides = {
  profile?: string;
  model?: string;
  temperature?: number;
  maxIters?: number;
};

/** Apply the selected profile (call > env/file default), then per-call fields. */
export function applyCall(cfg: Config, call: CallOverrides): Config {
  const name = call.profile ?? cfg.profile;
  let out: Config = { ...cfg };
  if (name !== undefined) {
    const prof = cfg.profiles[name];
    if (!prof) {
      const known = Object.keys(cfg.profiles).join(", ") || "none defined";
      throw new ConfigError(`unknown profile "${name}" (known: ${known})`);
    }
    out = { ...out, ...prof, profile: name };
  }
  if (call.model !== undefined) out.model = call.model;
  if (call.temperature !== undefined) out.temperature = call.temperature;
  if (call.maxIters !== undefined) out.maxIters = call.maxIters;
  return out;
}

/** Locate the config file: UNDERLING_CONFIG, else ~/.underling/config.json. */
export function configFilePath(env: Record<string, string | undefined>, home = homedir()): string | undefined {
  const explicit = env.UNDERLING_CONFIG?.trim();
  if (explicit) return explicit;
  const fallback = join(home, ".underling", "config.json");
  return existsSync(fallback) ? fallback : undefined;
}

export function loadConfig(env: Record<string, string | undefined> = process.env, home = homedir()): Config {
  const path = configFilePath(env, home);
  let file: Record<string, unknown> | undefined;
  if (path) {
    let text: string;
    try {
      text = readFileSync(path, "utf8");
    } catch (e) {
      throw new ConfigError(`cannot read config file ${path}: ${(e as Error).message}`);
    }
    try {
      const parsed: unknown = JSON.parse(text);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("top level must be a JSON object");
      }
      file = parsed as Record<string, unknown>;
    } catch (e) {
      throw new ConfigError(`invalid JSON in config file ${path}: ${(e as Error).message}`);
    }
  }
  return resolveConfig({ file, env, configPath: path, home });
}

/** Config with the api key masked, for status output and logs. */
export function describeConfig(cfg: Config): Record<string, unknown> {
  return {
    base_url: cfg.baseUrl,
    model: cfg.model ?? "(not set)",
    api_key: cfg.apiKey ? "***" : "(not set)",
    profile: cfg.profile ?? "(none)",
    profiles: Object.keys(cfg.profiles),
    context_tokens: cfg.contextTokens ?? "(auto)",
    max_output_tokens: cfg.maxOutputTokens,
    temperature: cfg.temperature,
    max_parallel: cfg.maxParallel,
    max_iters: cfg.maxIters,
    request_timeout: cfg.requestTimeoutSec,
    retries: cfg.retries,
    task_timeout: cfg.taskTimeoutSec,
    allow_shell: cfg.allowShell,
    review_on_finish: cfg.reviewOnFinish,
    shell_path: cfg.shellPath ?? "(auto)",
    shell_timeout: cfg.shellTimeoutSec,
    tool_result_cap: cfg.toolResultCap,
    extra_body_keys: Object.keys(cfg.extraBody),
    log_file: cfg.logFile ?? "(stderr only)",
    usage_log: cfg.usageLog ?? "(off)",
    max_failures: cfg.maxFailures,
    config_file: cfg.configPath ?? "(none)",
  };
}
