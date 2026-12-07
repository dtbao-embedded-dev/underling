/**
 * The `status` MCP tool: effective configuration (secrets masked), endpoint
 * health, the context window in use and the gate's load.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { describeConfig, type Config } from "../config.js";
import { contextWindow, endpointOf } from "../context-window.js";
import type { Gate } from "../gate.js";
import { listModels } from "../llm.js";

declare const __UNDERLING_VERSION__: string;

export async function statusReport(cfg: Config, gate: Gate): Promise<string> {
  let health: string;
  try {
    const models = await listModels({ ...endpointOf(cfg), requestTimeoutSec: 5, retries: 0 });
    const ids = models.map((m) => m.id);
    const listed = cfg.model ? (ids.includes(cfg.model) ? "listed" : "NOT listed by the server") : "not configured";
    health = `reachable; ${ids.length} model(s); configured model ${listed}`;
  } catch (e) {
    health = `UNREACHABLE — ${(e as Error).message}`;
  }
  const window = await contextWindow(cfg);
  const load = gate.stats();
  return [
    `underling ${__UNDERLING_VERSION__}`,
    `endpoint: ${cfg.baseUrl} — ${health}`,
    `context window: ${window.tokens} tokens (${window.source})`,
    `delegations: ${load.running} running, ${load.queued} queued, limit ${load.limit}`,
    `config:\n${JSON.stringify(describeConfig(cfg), null, 2)}`,
  ].join("\n");
}

export function registerStatus(server: McpServer, cfg: Config, gate: Gate): void {
  server.registerTool(
    "status",
    { description: "Show underling's configuration, whether the local model endpoint is reachable, and how many delegations are running or queued." },
    async () => ({ content: [{ type: "text", text: await statusReport(cfg, gate) }] }),
  );
}
