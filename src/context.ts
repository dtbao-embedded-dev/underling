/**
 * Keeps a delegation's conversation inside the model's context window. The
 * window is a server-side setting; the client can only send less. Oldest tool
 * results are elided first, then the oldest whole turns are dropped; the system
 * prompt, the task and the latest turn are always kept.
 */
import type { ChatMessage } from "./llm.js";

const ELIDED = "[output elided to fit the context window; re-run the tool if you still need it]";
const PER_MESSAGE = 4;

function messageChars(m: ChatMessage): number {
  let n = m.content?.length ?? 0;
  for (const c of m.tool_calls ?? []) n += c.function.name.length + c.function.arguments.length + 16;
  return n;
}

/**
 * Rough token count: about four characters per token. `ratio` corrects it with
 * what the server last reported (actual prompt tokens / estimate).
 */
export function estimateTokens(messages: ChatMessage[], ratio = 1): number {
  let chars = 0;
  for (const m of messages) chars += messageChars(m);
  return Math.ceil((chars / 4 + PER_MESSAGE * messages.length) * ratio);
}

/** Index ranges of turns: an assistant message plus the tool results answering it. */
function turns(messages: ChatMessage[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 2; i < messages.length; i++) {
    if (messages[i]?.role === "assistant") out.push([i, i]);
    else if (out.length) out[out.length - 1]![1] = i;
  }
  return out;
}

export function trimToBudget(
  messages: ChatMessage[],
  budget: number,
  ratio = 1,
): { messages: ChatMessage[]; elided: number } {
  if (estimateTokens(messages, ratio) <= budget) return { messages, elided: 0 };
  const out = messages.slice();
  let elided = 0;
  const all = turns(out);
  const older = all.slice(0, -1);

  // 1. Replace old tool output with a marker, oldest first.
  for (const [start, end] of older) {
    for (let i = start; i <= end; i++) {
      const m = out[i];
      if (m?.role === "tool" && m.content !== ELIDED) {
        out[i] = { ...m, content: ELIDED };
        elided++;
      }
    }
    if (estimateTokens(out, ratio) <= budget) return { messages: out, elided };
  }

  // 2. Drop whole old turns, so every tool result stays paired with its call.
  let dropFrom = 2;
  for (const [, end] of older) {
    const kept = [...out.slice(0, 2), ...out.slice(end + 1)];
    elided += end + 1 - dropFrom;
    dropFrom = end + 1;
    if (estimateTokens(kept, ratio) <= budget) return { messages: kept, elided };
  }
  const last = all.at(-1);
  return { messages: last ? [...out.slice(0, 2), ...out.slice(last[0])] : out.slice(0, 2), elided };
}
