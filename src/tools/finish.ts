import { optStr, type Tool } from "./types.js";

/** The loop stops when the model calls this; it never reaches run() there. */
export const finishTool: Tool = {
  name: "finish",
  description: "Call once the task is complete (or cannot be completed). The summary is the only text the caller receives: for a question or analysis task put the full answer in it; for a change say what changed and how it was verified.",
  parameters: {
    type: "object",
    properties: { summary: { type: "string", description: "The full answer for a question or analysis task; for a change: what was done, what was verified, what is left" } },
    required: ["summary"],
  },
  mutates: false,
  async run(args) {
    return optStr(args, "summary") ?? "";
  },
};
