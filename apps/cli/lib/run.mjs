import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "./args.mjs";
import { createClient } from "./client.mjs";
import { resolveSelection } from "./config.mjs";
import { ApiError, CliError, UsageError, redact } from "./errors.mjs";
import { confirm, interactive } from "./confirm.mjs";
import { keyValues, print, printSecret, table } from "./output.mjs";
import { GLOBAL_FLAGS, bindArguments, matchCommand } from "./registry.mjs";

const COMMANDS_DIR = fileURLToPath(new URL("./commands/", import.meta.url));

/**
 * @typedef {object} CommandContext
 * @property {Record<string, string|undefined>} args   named positionals
 * @property {Record<string, string|boolean>} flags   parsed flags
 * @property {boolean} json
 * @property {(data: unknown, human?: string|string[]) => void} print
 * @property {(data: unknown, human?: string|string[]) => void} printSecret  like print, without token redaction (token creation only)
 * @property {() => Promise<object>} me                                   cached GET /me
 * @property {(question: string) => Promise<void>} confirm              y/N prompt unless --yes
 * @property {typeof table} table
 * @property {typeof keyValues} keyValues
 * @property {() => ReturnType<typeof resolveSelection>} selection   resolved instance + token source
 * @property {() => ReturnType<typeof createClient>} client         authenticated /api/v1 client (throws without token)
 * @property {() => string} instanceUrl                             selected URL (throws when none)
 * @property {object[]} commands                                    all registered commands
 */

/** Loads every lib/commands/*.mjs (sorted) and returns their commands. */
export async function loadCommands() {
  const files = fs.readdirSync(COMMANDS_DIR).filter((f) => f.endsWith(".mjs")).sort();
  const commands = [];
  for (const file of files) {
    const mod = await import(pathToFileURL(path.join(COMMANDS_DIR, file)).href);
    if (!Array.isArray(mod.default)) throw new Error(`lib/commands/${file} must default-export an array of commands`);
    commands.push(...mod.default);
  }
  const names = new Set();
  for (const command of commands) {
    if (names.has(command.name)) throw new Error(`Duplicate command: ${command.name}`);
    names.add(command.name);
  }
  return commands;
}

export function booleanFlags(commands) {
  const set = new Set();
  for (const [name, spec] of Object.entries(GLOBAL_FLAGS)) if (spec.type === "boolean") set.add(name);
  for (const command of commands) for (const [name, spec] of Object.entries(command.flags)) if (spec.type === "boolean") set.add(name);
  return set;
}

export async function run(argv) {
  const commands = await loadCommands();
  const { positionals, flags } = parseArgs(argv, booleanFlags(commands));
  const json = flags.json === true;
  if (positionals.length === 0) positionals.push("help");
  if (flags.help === true) {
    if (positionals[0] !== "help") positionals.unshift("help");
    for (const name of Object.keys(flags)) if (name !== "json") delete flags[name];
  }
  const command = matchCommand(commands, positionals);
  if (!command) throw new UsageError(`Unknown command: ${positionals.join(" ")}. See: vibecal help`);
  const rest = positionals.slice(command.name.split(" ").length);
  const args = bindArguments(command, flags, rest);
  if (command.destructive && flags.yes !== true && !interactive()) {
    throw new UsageError(`"${command.name}" changes data irreversibly and needs --yes when not run in an interactive terminal. Confirm with the owner first, then re-run with --yes.`);
  }

  let cachedSelection;
  const selection = () => (cachedSelection ??= resolveSelection(flags));
  const instanceUrl = () => {
    const { url } = selection();
    if (!url) throw new UsageError("No instance selected. Run: vibecal context add <name> --url <url>, or pass --context / --instance.");
    return url;
  };
  let cachedMe;
  /** @type {CommandContext} */
  const ctx = {
    args,
    flags,
    json,
    print: (data, human) => print({ json }, data, human),
    printSecret: (data, human) => printSecret({ json }, data, human),
    me: () => (cachedMe ??= ctx.client().get("/me")),
    confirm: (question) => confirm(question, flags.yes === true),
    table,
    keyValues,
    selection,
    instanceUrl,
    client: () => {
      const url = instanceUrl();
      const { token, context } = selection();
      if (!token) {
        throw new UsageError(`No API token for ${url}. Create one in Settings → API tokens, then: printf %s "$TOKEN" | vibecal auth login${context ? ` --context ${context.name}` : ""} --token-stdin`);
      }
      return createClient(url, token);
    },
    commands,
  };
  await command.run(ctx);
}

/** Field errors `{field: [msg]}` as `  field: msg`; anything else as JSON. */
function detailLines(details) {
  if (details && typeof details === "object" && !Array.isArray(details)) {
    return Object.entries(details).map(([field, value]) => `  ${field}: ${Array.isArray(value) ? value.join("; ") : typeof value === "string" ? value : JSON.stringify(value)}`).join("\n");
  }
  return typeof details === "string" ? `  ${details}` : JSON.stringify(details, null, 2);
}

/** Prints an error and sets the exit code: 2 usage, 1 everything else. */
export function reportError(error, argv) {
  const json = argv.includes("--json") || argv.includes("--json=true");
  const usage = error instanceof UsageError;
  const code = usage ? "usage_error" : error instanceof ApiError || error instanceof CliError ? error.code : "error";
  const message = error instanceof Error ? error.message : String(error);
  const details = error instanceof ApiError ? error.body?.details : undefined;
  if (json) {
    process.stdout.write(redact(JSON.stringify({ error: code, message, ...(details !== undefined ? { details } : {}) }, null, 2)) + "\n");
  } else {
    const extra = details === undefined ? "" : `\n${detailLines(details)}`;
    process.stderr.write(redact(`vibecal: ${message}${extra}`) + "\n");
  }
  process.exitCode = usage ? 2 : 1;
}
