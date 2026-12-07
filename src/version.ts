/**
 * The package version, read at run time from package.json next to the bundle
 * (dist/../package.json) or the sources (src/../package.json). Reading it rather
 * than inlining it at build time keeps dist/ unchanged by a release.
 */
import { readFileSync } from "node:fs";

let cached: string | undefined;

export function packageVersion(): string {
  if (cached === undefined) {
    try {
      const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version?: string };
      cached = pkg.version ?? "unknown";
    } catch {
      cached = "unknown";
    }
  }
  return cached;
}
