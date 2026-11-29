import { UsageError } from "./errors.mjs";

/** Flags every command accepts. */
export const GLOBAL_FLAGS = {
  json: { type: "boolean", description: "Print raw JSON (API response or {error,message})" },
  help: { type: "boolean", description: "Show help for the command" },
  context: { type: "string", description: "Use this named context" },
  instance: { type: "string", description: "Use this instance URL (web origin)" },
};

/**
 * Declares a command. Command files in lib/commands/ default-export an array
 * of these; run.mjs loads every file in that directory.
 *
 * @param {object} spec
 * @param {string} spec.name         words, e.g. "event-types list"
 * @param {string} spec.summary      one line for help
 * @param {string} [spec.usage]      usage line without the "vibecal " prefix
 * @param {{name: string, required?: boolean, variadic?: boolean, description?: string}[]} [spec.args]
 *   a `variadic` last arg receives all remaining words joined by spaces
 * @param {Record<string, {type: "string"|"boolean", required?: boolean, choices?: string[], description?: string}>} [spec.flags]
 * @param {(ctx: import("./run.mjs").CommandContext) => Promise<void>|void} spec.run
 */
export function defineCommand(spec) {
  if (!spec?.name || typeof spec.run !== "function") throw new Error("defineCommand needs name and run");
  return { args: [], flags: {}, usage: spec.name, ...spec };
}

/** Longest registered command name that prefixes the positionals. */
export function matchCommand(commands, positionals) {
  let best = null;
  for (const command of commands) {
    const words = command.name.split(" ");
    if (words.length > positionals.length) continue;
    if (words.every((word, i) => positionals[i] === word) && (!best || words.length > best.name.split(" ").length)) best = command;
  }
  return best;
}

/** Validates flags and maps positionals to named args. */
export function bindArguments(command, flags, rest) {
  const allowed = { ...GLOBAL_FLAGS, ...command.flags };
  for (const name of Object.keys(flags)) {
    if (!Object.hasOwn(allowed, name)) throw new UsageError(`Unknown option --${name} for "${command.name}". See: vibecal ${command.name} --help`);
  }
  for (const [name, spec] of Object.entries(command.flags)) {
    if (spec.required && flags[name] === undefined) throw new UsageError(`Missing --${name}. Usage: vibecal ${command.usage}`);
    if (spec.choices && flags[name] !== undefined && !spec.choices.includes(flags[name])) {
      throw new UsageError(`--${name} must be one of ${spec.choices.join(", ")}.`);
    }
  }
  const last = command.args.at(-1);
  if (last?.variadic) {
    const fixed = command.args.length - 1;
    rest = [...rest.slice(0, fixed), ...(rest.length > fixed ? [rest.slice(fixed).join(" ")] : [])];
  }
  if (rest.length > command.args.length) throw new UsageError(`Unexpected argument "${rest[command.args.length]}". Usage: vibecal ${command.usage}`);
  const args = {};
  command.args.forEach((arg, i) => {
    if (rest[i] === undefined && arg.required) throw new UsageError(`Missing <${arg.name}>. Usage: vibecal ${command.usage}`);
    args[arg.name] = rest[i];
  });
  return args;
}

/** Machine-readable spec for `commands --json`. */
export function describeCommand(command) {
  return {
    name: command.name,
    summary: command.summary,
    usage: `vibecal ${command.usage}`,
    args: command.args,
    flags: Object.entries(command.flags).map(([name, spec]) => ({ name: `--${name}`, ...spec })),
  };
}
