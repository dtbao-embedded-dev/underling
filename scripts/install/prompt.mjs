// Line-based questions on stdin; works for a terminal and for piped answers.
import readline from "node:readline";

export function openPrompter() {
  // One interface and its async iterator: rl.question drops lines that are
  // already buffered when input is piped.
  const rl = readline.createInterface({ input: process.stdin, terminal: false });
  const lines = rl[Symbol.asyncIterator]();
  return {
    /** Resolves to the trimmed answer, or null at end of input. */
    async ask(prompt) {
      process.stdout.write(prompt);
      const r = await lines.next();
      return r.done ? null : r.value.trim();
    },
    /** Enter means yes; end of input means no, so piped runs never say yes by accident. */
    async yes(prompt) {
      const answer = await this.ask(`${prompt} [Y/n]: `);
      return answer !== null && (answer === "" || /^y(es)?$/i.test(answer));
    },
    close: () => rl.close(),
  };
}
