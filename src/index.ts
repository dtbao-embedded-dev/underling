/**
 * Entry point of the underling MCP server (stdio). Side effects live here only:
 * load the configuration, register the tools, connect, probe the endpoint.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./config.js";
import { endpointOf } from "./context-window.js";
import { createGate } from "./gate.js";
import { listModels } from "./llm.js";
import { log, setLogFile } from "./log.js";
import { registerDelegate } from "./mcp/delegate.js";
import { registerStatus } from "./mcp/status.js";

declare const __UNDERLING_VERSION__: string;

/** Startup probe: warn early, never fail — the endpoint may come up later. */
async function probe(cfg: ReturnType<typeof loadConfig>): Promise<void> {
  try {
    const models = await listModels({ ...endpointOf(cfg), requestTimeoutSec: 5, retries: 0 });
    if (cfg.model && !models.some((m) => m.id === cfg.model)) {
      log("warn", `model ${cfg.model} is not listed by ${cfg.baseUrl}`);
    }
  } catch (e) {
    log("warn", `endpoint check failed: ${(e as Error).message}`);
  }
  if (!cfg.model) log("warn", "no model configured; delegate calls will fail until one is set");
}

async function main(): Promise<void> {
  const cfg = loadConfig();
  setLogFile(cfg.logFile);
  const gate = createGate(cfg.maxParallel);
  const server = new McpServer({ name: "underling", version: __UNDERLING_VERSION__ });
  registerDelegate(server, cfg, gate);
  registerStatus(server, cfg, gate);
  await server.connect(new StdioServerTransport());
  log("info", `underling ${__UNDERLING_VERSION__} ready — ${cfg.baseUrl}, model ${cfg.model ?? "(not set)"}, max_parallel ${cfg.maxParallel}`);
  void probe(cfg);
}

main().catch((e: unknown) => {
  log("error", (e as Error).message);
  process.exit(1);
});
