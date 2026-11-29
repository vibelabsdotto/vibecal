import { UsageError } from "../errors.mjs";
import { GLOBAL_FLAGS, defineCommand, describeCommand, matchCommand } from "../registry.mjs";

const SELECTION = `Instance selection: --context <name> | --instance <url> > VIBECAL_INSTANCE > local current context (./.vibecal) > global current context (~/.config/vibecal).
Token: VIBECAL_TOKEN > token stored on the selected context.`;

/** Machine-readable spec of the whole CLI, generated from the registry. */
export function commandSpec(commands) {
  return {
    name: "vibecal",
    globalFlags: Object.entries(GLOBAL_FLAGS).map(([name, s]) => ({ name: `--${name}`, type: s.type, required: false, default: null, description: s.description })),
    exitCodes: { 0: "success", 1: "API, connection or check failure ({error, message} with --json)", 2: "usage error (unknown command or flag, missing argument, --yes needed)" },
    commands: commands.map(describeCommand),
  };
}

function globalFlagHelp() {
  return Object.entries(GLOBAL_FLAGS).map(([name, spec]) => `  --${name}${spec.type === "string" ? " <value>" : ""}  ${spec.description}`);
}

function commandHelp(command) {
  const lines = [`vibecal ${command.usage}`, "", command.summary];
  if (command.destructive) lines.push("Destructive: prompts in a terminal, otherwise needs --yes.");
  if (command.args.length) {
    lines.push("", "Arguments:");
    for (const arg of command.args) lines.push(`  <${arg.name}>${arg.required ? "" : " (optional)"}  ${arg.description ?? ""}`.trimEnd());
  }
  const flags = Object.entries(command.flags);
  if (flags.length) {
    lines.push("", "Options:");
    for (const [name, spec] of flags) {
      const value = spec.type === "boolean" ? "" : spec.choices ? ` <${spec.choices.join("|")}>` : spec.type === "integer" ? " <n>" : " <value>";
      const notes = [spec.required ? "required" : null, spec.default !== undefined ? `default ${spec.default}` : null].filter(Boolean);
      lines.push(`  --${name}${value}${notes.length ? ` (${notes.join(", ")})` : ""}  ${spec.description ?? ""}`.trimEnd());
    }
  }
  lines.push("", "Example:", `  ${command.example}`);
  lines.push("", "Global options:", ...globalFlagHelp());
  return lines;
}

export default [
  defineCommand({
    name: "help",
    summary: "Show all commands or help for one command",
    usage: "help [command]",
    example: "vibecal help schedules set-hours",
    args: [{ name: "command", variadic: true, description: "e.g. context add" }],
    run(ctx) {
      const topic = ctx.args.command;
      if (topic) {
        const exact = matchCommand(ctx.commands.filter((c) => c.name !== "help"), topic.split(" "));
        if (exact) return ctx.print({ help: describeCommand(exact) }, commandHelp(exact));
        const group = ctx.commands.filter((c) => c.name.startsWith(`${topic} `));
        if (!group.length) throw new UsageError(`Unknown command: ${topic}. See: vibecal help`);
        return ctx.print({ commands: group.map(describeCommand) }, group.flatMap((c) => [`  vibecal ${c.usage}`, `      ${c.summary}`]));
      }
      const lines = ["vibecal — VibeCal CLI", "", "Usage: vibecal <command> [options]", "", "Commands:"];
      const width = Math.max(...ctx.commands.map((c) => c.name.length)) + 2;
      for (const c of ctx.commands) lines.push(`  ${c.name.padEnd(width)}${c.summary}`);
      lines.push("", SELECTION, "", "Global options:", ...globalFlagHelp(), "", "Run `vibecal help <command>` for details, `vibecal commands --json` for a machine-readable spec.");
      return ctx.print({ commands: ctx.commands.map(describeCommand) }, lines);
    },
  }),
  defineCommand({
    name: "commands",
    summary: "List every command with args and flags (use --json for agents)",
    example: "vibecal commands --json",
    run(ctx) {
      ctx.print(commandSpec(ctx.commands), ctx.commands.map((c) => `vibecal ${c.usage}`));
    },
  }),
];
