// UserPromptSubmit hook: when a prompt asks for the local model, or describes
// bulk mechanical work, remind the assistant that `delegate` exists. Silent
// otherwise, so ordinary prompts cost no extra context.
const EXPLICIT = /\b(underling|local (llm|model)|offload|delegate)\b/i;
const BULK = /\b(every|all|each) (file|files|module|modules|test|tests|component|components)\b|\bboilerplate\b|\bscaffold(ing)?\b|\b(bulk|mass|mechanical)\b|\brename .+ (across|everywhere|throughout)\b|\b(find|list) (all|every)\b/i;

const MESSAGE =
  "underling: the MCP tool `delegate` hands a self-contained task to a local LLM subagent " +
  "(it cannot see this conversation; give a complete task, an absolute working_dir and how to verify). " +
  "See the underling skill for when it fits.";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (c) => (input += c));
process.stdin.on("end", () => {
  let prompt = "";
  try {
    prompt = String(JSON.parse(input).prompt ?? "");
  } catch {
    return; // malformed input: say nothing, never block the prompt
  }
  if (!EXPLICIT.test(prompt) && !BULK.test(prompt)) return;
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: MESSAGE },
  }));
});
