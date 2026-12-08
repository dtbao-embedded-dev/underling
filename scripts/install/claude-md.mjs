// The delegation-rules block inside a CLAUDE.md: kept between markers, so a
// rerun replaces it instead of adding a second copy.
import fs from "node:fs";
import path from "node:path";
import { Refusal, UsageError } from "./errors.mjs";

export const BEGIN = "<!-- underling:begin -->";
export const END = "<!-- underling:end -->";
const UNMARKED = /^#{1,6}\s+Local LLM Delegation \(underling\)\s*$/m;

function readSource(file) {
  if (!fs.existsSync(file)) throw new UsageError(`source not found: ${file}`);
  return fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n").replace(/\s+$/, "");
}

function findBlock(text, target) {
  const start = text.indexOf(BEGIN);
  const endMark = text.indexOf(END);
  const beginCount = text.split(BEGIN).length - 1;
  const endCount = text.split(END).length - 1;
  if (beginCount !== endCount || beginCount > 1 || endMark < start) {
    throw new Refusal(`malformed underling markers in ${target}`);
  }
  if (start === -1) return null;
  let end = endMark + END.length;
  if (text.slice(end, end + 1) === "\n") end += 1;
  return { start, end };
}

function applyBlock(text, block, target) {
  const found = findBlock(text, target);
  if (found) return text.slice(0, found.start) + block + text.slice(found.end);
  if (UNMARKED.test(text)) {
    throw new Refusal(
      `${target} already has an unmarked "Local LLM Delegation (underling)" section; remove it, or wrap it in ${BEGIN} / ${END}, then rerun`,
    );
  }
  if (text === "") return block;
  return (text.endsWith("\n") ? text : text + "\n") + "\n" + block;
}

function removeBlock(text, target) {
  const found = findBlock(text, target);
  if (!found) return null;
  let head = text.slice(0, found.start);
  if (head.endsWith("\n\n")) head = head.slice(0, -1);
  return head + text.slice(found.end);
}

/**
 * Installs (or with remove: true, removes) the rules block in target.
 * Returns { status, file, backup } where status is installed, updated,
 * unchanged, removed or absent. Writes nothing when dryRun is set.
 */
export function updateRules({ target, source, remove = false, dryRun = false }) {
  const exists = fs.existsSync(target);
  const raw = exists ? fs.readFileSync(target, "utf8") : "";
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const text = raw.replace(/\r\n/g, "\n");

  let next;
  let status;
  if (remove) {
    next = exists ? removeBlock(text, target) : null;
    if (next === null) return { status: "absent", file: target };
    status = "removed";
  } else {
    next = applyBlock(text, `${BEGIN}\n${readSource(source)}\n${END}\n`, target);
    status = exists ? "updated" : "installed";
  }
  if (exists && next === text) return { status: "unchanged", file: target };

  const backup = exists ? target + ".bak" : undefined;
  if (!dryRun) {
    if (backup) fs.copyFileSync(target, backup);
    else fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, eol === "\n" ? next : next.replace(/\n/g, "\r\n"));
  }
  return { status, file: target, backup };
}
