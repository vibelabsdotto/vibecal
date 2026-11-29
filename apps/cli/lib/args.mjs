import { UsageError } from "./errors.mjs";

/**
 * Splits argv into positionals and flags. `booleans` lists flags that never
 * take a value; every other `--flag` consumes the next argument (or `=value`).
 * Flags may appear anywhere; `--` ends flag parsing.
 */
export function parseArgs(argv, booleans = new Set()) {
  const flags = Object.create(null);
  const positionals = [];
  for (let i = 0; i < argv.length; i++) {
    let arg = argv[i];
    if (arg === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (arg === "-h") arg = "--help";
    if (!arg.startsWith("--") || arg === "-") {
      if (/^-[a-zA-Z]/.test(arg)) throw new UsageError(`Unknown option ${arg}.`);
      positionals.push(arg);
      continue;
    }
    const eq = arg.indexOf("=");
    const name = arg.slice(2, eq === -1 ? undefined : eq);
    if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new UsageError(`Invalid option ${arg}.`);
    if (Object.hasOwn(flags, name)) throw new UsageError(`--${name} may only be given once.`);
    if (booleans.has(name)) {
      const raw = eq === -1 ? "true" : arg.slice(eq + 1);
      if (raw !== "true" && raw !== "false") throw new UsageError(`--${name} does not take a value.`);
      flags[name] = raw === "true";
      continue;
    }
    const value = eq === -1 ? argv[++i] : arg.slice(eq + 1);
    if (value === undefined || (eq === -1 && value.startsWith("--"))) throw new UsageError(`--${name} needs a value.`);
    flags[name] = value;
  }
  return { positionals, flags };
}
