/**
 * Read-only summary of what a delegation changed in a git working tree. Never
 * touches the index.
 */
import { execFile } from "node:child_process";

function git(cwd: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    execFile("git", ["-C", cwd, ...args], { timeout: 15000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => resolve(err ? "" : stdout.trim()));
  });
}

/** `git diff --stat` plus untracked files; empty when not a repository or clean. */
export async function gitChangeReport(root: string): Promise<string> {
  const [stat, untracked] = await Promise.all([
    git(root, ["diff", "--stat"]),
    git(root, ["ls-files", "--others", "--exclude-standard"]),
  ]);
  const parts: string[] = [];
  if (stat) parts.push(stat);
  if (untracked) parts.push(`untracked:\n${untracked.split("\n").map((f) => `  ${f}`).join("\n")}`);
  return parts.join("\n");
}
