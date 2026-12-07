import { optStr, type Tool } from "./types.js";

/** The loop stops when the model calls this; it never reaches run() there. */
export const finishTool: Tool = {
  name: "finish",
  description: "Call once the task is complete (or cannot be completed). Give a short summary of what you changed and how you verified it.",
  parameters: {
    type: "object",
    properties: { summary: { type: "string", description: "What was done, what was verified, what is left" } },
    required: ["summary"],
  },
  mutates: false,
  async run(args) {
    return optStr(args, "summary") ?? "";
  },
};
