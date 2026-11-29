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
 * @param {string} [spec.example]    a complete example invocation ("vibecal …")
 * @param {boolean} [spec.destructive] needs --yes without a TTY (adds the flag)
 * @param {{name: string, required?: boolean, variadic?: boolean, description?: string}[]} [spec.args]
 *   a `variadic` last arg receives all remaining words joined by spaces
 * @param {Record<string, {type: "string"|"boolean"|"integer", required?: boolean, choices?: string[], default?: unknown, description?: string}>} [spec.flags]
 *   `integer` flags arrive in ctx.flags as numbers; `default` is documentation only
 * @param {(ctx: import("./run.mjs").CommandContext) => Promise<void>|void} spec.run
 */
export function defineCommand(spec) {
  if (!spec?.name || typeof spec.run !== "function") throw new Error("defineCommand needs name and run");
  const flags = { ...spec.flags };
  if (spec.destructive) flags.yes = { type: "boolean", description: "Confirm without a prompt (required when not interactive)" };
  return { args: [], usage: spec.name, example: `vibecal ${spec.name}`, destructive: false, ...spec, flags };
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
    if (spec.type === "integer" && flags[name] !== undefined) {
      if (!/^-?\d{1,9}$/.test(flags[name])) throw new UsageError(`--${name} must be a whole number (got "${flags[name]}").`);
      flags[name] = Number(flags[name]);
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
    description: command.summary,
    usage: `vibecal ${command.usage}`,
    example: command.example,
    destructive: command.destructive,
    args: command.args.map((arg) => ({ name: arg.name, required: arg.required === true, variadic: arg.variadic === true, description: arg.description ?? "" })),
    flags: Object.entries(command.flags).map(([name, spec]) => ({
      name: `--${name}`,
      type: spec.type,
      required: spec.required === true,
      default: spec.default ?? null,
      ...(spec.choices ? { choices: spec.choices } : {}),
      description: spec.description ?? "",
    })),
  };
}
