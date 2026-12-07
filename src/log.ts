/**
 * Diagnostics go to stderr and, when configured, to a log file. Never stdout:
 * stdout carries the MCP JSON-RPC stream.
 */
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

let logFile: string | undefined;

export function setLogFile(path: string | undefined): void {
  logFile = path;
  if (path) mkdirSync(dirname(path), { recursive: true });
}

export function log(level: "info" | "warn" | "error", message: string): void {
  const line = `${new Date().toISOString()} [underling] ${level}: ${message}\n`;
  process.stderr.write(line);
  if (logFile) {
    try {
      appendFileSync(logFile, line);
    } catch {
      // A broken log file must never take the server down.
    }
  }
}
