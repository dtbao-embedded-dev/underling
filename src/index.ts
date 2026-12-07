/**
 * Entry point of the underling MCP server. Side effects live here only.
 */
import { loadConfig } from "./config.js";
import { log, setLogFile } from "./log.js";

declare const __UNDERLING_VERSION__: string;

function main(): void {
  const cfg = loadConfig();
  setLogFile(cfg.logFile);
  log("info", `underling ${__UNDERLING_VERSION__} starting`);
}

try {
  main();
} catch (e) {
  log("error", (e as Error).message);
  process.exitCode = 1;
}
