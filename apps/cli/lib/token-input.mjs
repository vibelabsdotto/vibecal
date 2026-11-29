import { CliError, UsageError } from "./errors.mjs";
import { TOKEN_PATTERN } from "./config.mjs";

/** Reads one token line from piped stdin. Tokens are never accepted as argv. */
export async function readTokenFromStdin(stdin = process.stdin) {
  if (stdin.isTTY) throw new UsageError("--token-stdin needs piped input, e.g. printf %s \"$TOKEN\" | vibecal auth login --token-stdin");
  const chunks = [];
  let length = 0;
  for await (const chunk of stdin) {
    length += chunk.length;
    if (length > 256) throw new CliError("Token input is too long.", "invalid_token");
    chunks.push(chunk);
  }
  const token = Buffer.concat(chunks).toString("utf8").replace(/\r?\n$/, "");
  if (!TOKEN_PATTERN.test(token)) throw new CliError("Token must be vcal_ followed by 48 lowercase hex characters.", "invalid_token");
  return token;
}
