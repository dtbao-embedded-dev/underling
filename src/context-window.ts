/**
 * The context window a delegation must fit: the configured value, else what the
 * server reports for the model (cached per endpoint and model), else a safe default.
 */
import type { Config } from "./config.js";
import { listModels, type Endpoint } from "./llm.js";

export const FALLBACK_CONTEXT_TOKENS = 32768;
const cache = new Map<string, number | undefined>();

export type ContextWindow = { tokens: number; source: "config" | "server" | "default" };

export function endpointOf(cfg: Config): Endpoint {
  return { baseUrl: cfg.baseUrl, apiKey: cfg.apiKey, requestTimeoutSec: cfg.requestTimeoutSec, retries: cfg.retries };
}

export async function contextWindow(cfg: Config, list = listModels): Promise<ContextWindow> {
  if (cfg.contextTokens) return { tokens: cfg.contextTokens, source: "config" };
  const key = `${cfg.baseUrl}|${cfg.model}`;
  if (!cache.has(key)) {
    try {
      const models = await list({ ...endpointOf(cfg), requestTimeoutSec: 10, retries: 0 });
      cache.set(key, models.find((m) => m.id === cfg.model)?.contextLength);
    } catch {
      return { tokens: FALLBACK_CONTEXT_TOKENS, source: "default" }; // not cached: retry next time
    }
  }
  const tokens = cache.get(key);
  return tokens ? { tokens, source: "server" } : { tokens: FALLBACK_CONTEXT_TOKENS, source: "default" };
}
