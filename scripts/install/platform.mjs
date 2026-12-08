// What this machine has: OS, shell, Node, git and (on Windows) Git Bash.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const MIN_NODE_MAJOR = 20;

function osName() {
  if (process.platform === "win32") return os.version() || `Windows ${os.release()}`;
  if (process.platform === "darwin") return `macOS (Darwin ${os.release()})`;
  if (process.platform === "linux") {
    let name = "Linux";
    try {
      const release = fs.readFileSync("/etc/os-release", "utf8");
      name = /^PRETTY_NAME="?([^"\n]+)"?/m.exec(release)?.[1] ?? name;
    } catch {
      // no os-release: keep the generic name
    }
    try {
      if (fs.readFileSync("/proc/version", "utf8").toLowerCase().includes("microsoft")) name += " (WSL)";
    } catch {
      // unreadable /proc/version: not worth failing over
    }
    return name;
  }
  return process.platform;
}

function shellName() {
  if (process.platform !== "win32") return path.basename(process.env.SHELL ?? "sh");
  if (process.env.MSYSTEM) return "Git Bash";
  return process.env.PSModulePath && !process.env.PROMPT ? "PowerShell" : "cmd";
}

function gitVersion() {
  const r = spawnSync("git", ["--version"], { encoding: "utf8" });
  return r.status === 0 ? /(\d+\.\d+\.\d+)/.exec(r.stdout)?.[1] ?? r.stdout.trim() : null;
}

// The subagent's shell tool needs bash on Windows; look where Git for Windows puts it.
function findGitBash() {
  if (process.platform !== "win32") return null;
  const candidates = [
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, "Git", "bin", "bash.exe"),
    process.env["ProgramFiles(x86)"] && path.join(process.env["ProgramFiles(x86)"], "Git", "bin", "bash.exe"),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Programs", "Git", "bin", "bash.exe"),
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) ?? null;
}

/** Everything the installer reports about the machine, without side effects. */
export function detectPlatform() {
  const nodeMajor = Number(process.versions.node.split(".")[0]);
  return {
    os: osName(),
    arch: process.arch,
    shell: shellName(),
    node: process.version,
    nodeOk: nodeMajor >= MIN_NODE_MAJOR,
    git: gitVersion(),
    gitBash: findGitBash(),
    windows: process.platform === "win32",
  };
}
