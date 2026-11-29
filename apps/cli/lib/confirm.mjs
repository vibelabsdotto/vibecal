import readline from "node:readline/promises";
import { CliError } from "./errors.mjs";

/** True when a human can answer a prompt (stdin and stderr are terminals). */
export function interactive() {
  return Boolean(process.stdin.isTTY && process.stderr.isTTY);
}

/** Asks `question [y/N]` on stderr unless `yes`. Throws `aborted` on anything but y/yes. */
export async function confirm(question, yes) {
  if (yes) return;
  const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
  try {
    const answer = await rl.question(`${question} [y/N] `);
    if (!/^y(es)?$/i.test(answer.trim())) throw new CliError("Aborted, nothing changed.", "aborted");
  } finally {
    rl.close();
  }
}
