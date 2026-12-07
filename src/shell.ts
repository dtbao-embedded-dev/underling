/**
 * Finds a shell for the subagent's `shell` tool and runs commands in it,
 * asynchronously so a long command never blocks other delegations.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { basename } from "node:path";

export type Shell = { path: string; argsFor(command: string): string[] };

// Git Bash, not System32\bash.exe, which is the WSL launcher.
const WINDOWS_BASH = [
  "C:\\Program Files\\Git\\bin\\bash.exe",
  "C:\\Program Files (x86)\\Git\\bin\\bash.exe",
];

function shellFor(path: string): Shell {
  const name = basename(path).toLowerCase().replace(/\.exe$/, "");
  if (name === "cmd") return { path, argsFor: (c) => ["/d", "/s", "/c", c] };
  if (name === "powershell" || name === "pwsh") {
    return { path, argsFor: (c) => ["-NoProfile", "-NonInteractive", "-Command", c] };
  }
  return { path, argsFor: (c) => ["-c", c] };
}

/** Configured shell, else Git Bash on Windows, else bash/sh; undefined when none exists. */
export function resolveShell(
  configured: string | undefined,
  platform: NodeJS.Platform = process.platform,
  exists: (p: string) => boolean = existsSync,
): Shell | undefined {
  if (configured) return shellFor(configured);
  const candidates = platform === "win32" ? WINDOWS_BASH : ["/bin/bash", "/usr/bin/bash", "/bin/sh"];
  const found = candidates.find((p) => exists(p));
  return found ? shellFor(found) : undefined;
}

export type ShellResult = { code: number | null; output: string; timedOut: boolean };

function killTree(pid: number): void {
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { windowsHide: true });
  } else {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      // Already gone.
    }
  }
}

export function runShell(shell: Shell, command: string, cwd: string, timeoutSec: number): Promise<ShellResult> {
  return new Promise((resolvePromise) => {
    const child = spawn(shell.path, shell.argsFor(command), {
      cwd,
      windowsHide: true,
      // Own process group on POSIX so the whole tree can be killed on timeout.
      detached: process.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"],
    });
    const chunks: string[] = [];
    let size = 0;
    const keep = (b: Buffer): void => {
      if (size > 4 * 1024 * 1024) return;
      size += b.length;
      chunks.push(b.toString("utf8"));
    };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      if (child.pid !== undefined) killTree(child.pid);
    }, timeoutSec * 1000);

    child.on("error", (e) => {
      clearTimeout(timer);
      resolvePromise({ code: null, output: `failed to start ${shell.path}: ${e.message}`, timedOut: false });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolvePromise({ code, output: chunks.join(""), timedOut });
    });
  });
}
