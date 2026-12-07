// Bundles the MCP server into one self-contained file, dist/index.js.
// A plugin installed from git runs no build step, so this file is committed.
import { build } from "esbuild";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

await build({
  entryPoints: ["src/index.ts"],
  outfile: "dist/index.js",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node18",
  legalComments: "none",
  logLevel: "warning",
  define: { __UNDERLING_VERSION__: JSON.stringify(pkg.version) },
  // Some bundled CommonJS dependencies call require(); give ESM output one.
  banner: {
    js: "import { createRequire as __underlingRequire } from 'node:module';\n" +
        "const require = __underlingRequire(import.meta.url);",
  },
});
