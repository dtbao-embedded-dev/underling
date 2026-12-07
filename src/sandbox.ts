/**
 * Confines every path a subagent names to its working directory. Resolution
 * follows links: a path is accepted only when the real location of its deepest
 * existing ancestor lies inside the real root, so a symlink or junction cannot
 * lead outside.
 */
import { existsSync, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export class SandboxError extends Error {
  override name = "SandboxError";
}

export type Sandbox = {
  /** Real path of the working directory. */
  root: string;
  /** Absolute real path for `p` (relative to root, or absolute), or throw. */
  resolve(p: string): string;
  /** Root-relative display path with forward slashes. */
  relative(abs: string): string;
};

const caseless = process.platform === "win32" || process.platform === "darwin";
const norm = (p: string): string => (caseless ? p.toLowerCase() : p);

function inside(root: string, candidate: string): boolean {
  const r = norm(root);
  const c = norm(candidate);
  return c === r || c.startsWith(r.endsWith(sep) ? r : r + sep);
}

/** Real path of `p`; for a path that does not exist yet, of its deepest existing ancestor. */
function realOf(p: string): string {
  let existing = p;
  const rest: string[] = [];
  while (!existsSync(existing)) {
    const parent = dirname(existing);
    if (parent === existing) break;
    rest.unshift(existing.slice(parent.length).replace(/^[\\/]+/, ""));
    existing = parent;
  }
  const real = realpathSync.native(existing);
  return rest.length ? join(real, ...rest) : real;
}

export function openSandbox(workingDir: string): Sandbox {
  const abs = resolve(workingDir);
  if (!existsSync(abs) || !statSync(abs).isDirectory()) {
    throw new SandboxError(`working_dir ${JSON.stringify(workingDir)} is not an existing directory`);
  }
  const root = realpathSync.native(abs);

  return {
    root,
    resolve(p: string): string {
      const target = isAbsolute(p) ? resolve(p) : resolve(root, p);
      // Lexical check first: cheap, and catches `..` before touching the disk.
      if (!inside(root, target)) throw new SandboxError(`path ${p} escapes working_dir`);
      const real = realOf(target);
      if (!inside(root, real)) throw new SandboxError(`path ${p} escapes working_dir through a link`);
      return real;
    },
    relative(absPath: string): string {
      return relative(root, absPath).split(sep).join("/") || ".";
    },
  };
}
