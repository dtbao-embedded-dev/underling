import { optStr, type Tool } from "./types.js";

/** The loop stops when the model calls this; it never reaches run() there. */
export const finishTool: Tool = {
  name: "finish",
  description: "Call once the task is complete (or cannot be completed). The caller receives only these arguments: put the result the task asks for in answer, and what you did in summary.",
  parameters: {
    type: "object",
    properties: {
      answer: {
        type: "string",
        description: "The full content the task asks for (a list, a table, findings), not a note that you produced it. Empty for a pure code change.",
      },
      summary: { type: "string", description: "What was done, what was verified, what is left" },
    },
    required: ["summary"],
  },
  mutates: false,
  async run(args) {
    return optStr(args, "summary") ?? "";
  },
};
