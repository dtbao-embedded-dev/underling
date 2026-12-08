// Claude Code keeps a copy of every installed plugin under
// <config>/plugins/cache/<marketplace>/<plugin>/<version>. An uninstall leaves
// that copy behind, and an update that keeps the version keeps serving it, so
// the installer deletes this plugin's copies before it installs again.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Folder names this plugin has been cached under: its name, and the pre-v0.4.0 one.
export const CACHED_NAMES = ["subagent", "underling"];

/** <config>/plugins/cache/<marketplace>, with <config> from CLAUDE_CONFIG_DIR, else ~/.claude. */
export function defaultCacheRoot(marketplace) {
  const config = process.env.CLAUDE_CONFIG_DIR?.trim() || path.join(os.homedir(), ".claude");
  return path.join(config, "plugins", "cache", marketplace);
}

/** The marketplace folder holding an installPath (<root>/<plugin>/<version>), or null when it is not under a cache. */
export function cacheRootOf(installPath) {
  if (!installPath) return null;
  const root = path.dirname(path.dirname(path.resolve(installPath)));
  return path.basename(path.dirname(root)) === "cache" ? root : null;
}

/** Deletes <root>/<name> for every cached name under every root; returns the folders deleted (or that would be). */
export function removeCaches(roots, dryRun) {
  const removed = [];
  for (const root of new Set(roots.filter(Boolean).map((r) => path.resolve(r)))) {
    for (const name of CACHED_NAMES) {
      const dir = path.join(root, name);
      if (!fs.existsSync(dir)) continue;
      if (dryRun) console.log(`  dry run: delete ${dir}`);
      else fs.rmSync(dir, { recursive: true, force: true });
      removed.push(dir);
    }
  }
  return removed;
}
