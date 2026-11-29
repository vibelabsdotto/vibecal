import { UsageError } from "../errors.mjs";
import { GLOBAL_FLAGS, defineCommand, describeCommand, matchCommand } from "../registry.mjs";

const SELECTION = `Instance selection: --context <name> | --instance <url> > VIBECAL_INSTANCE > local current context (./.vibecal) > global current context (~/.config/vibecal).
Token: VIBECAL_TOKEN > token stored on the selected context.`;

function globalFlagHelp() {
  return Object.entries(GLOBAL_FLAGS).map(([name, spec]) => `  --${name}${spec.type === "string" ? " <value>" : ""}  ${spec.description}`);
}

function commandHelp(command) {
  const lines = [`vibecal ${command.usage}`, "", command.summary];
  if (command.args.length) {
    lines.push("", "Arguments:");
    for (const arg of command.args) lines.push(`  <${arg.name}>${arg.required ? "" : " (optional)"}  ${arg.description ?? ""}`.trimEnd());
  }
  const flags = Object.entries(command.flags);
  if (flags.length) {
    lines.push("", "Options:");
    for (const [name, spec] of flags) {
      const value = spec.type === "string" ? (spec.choices ? ` <${spec.choices.join("|")}>` : " <value>") : "";
      lines.push(`  --${name}${value}${spec.required ? " (required)" : ""}  ${spec.description ?? ""}`.trimEnd());
    }
  }
  lines.push("", "Global options:", ...globalFlagHelp());
  return lines;
}

export default [
  defineCommand({
    name: "help",
    summary: "Show all commands or help for one command",
    usage: "help [command]",
    args: [{ name: "command", variadic: true, description: "e.g. context add" }],
    run(ctx) {
      const topic = ctx.args.command;
      if (topic) {
        const exact = matchCommand(ctx.commands.filter((c) => c.name !== "help"), topic.split(" "));
        if (exact) return ctx.print({ help: describeCommand(exact) }, commandHelp(exact));
        const group = ctx.commands.filter((c) => c.name.startsWith(`${topic} `));
        if (!group.length) throw new UsageError(`Unknown command: ${topic}. See: vibecal help`);
        return ctx.print({ commands: group.map(describeCommand) }, group.map((c) => `  vibecal ${c.usage.padEnd(48)} ${c.summary}`));
      }
      const lines = ["vibecal — VibeCal CLI", "", "Usage: vibecal <command> [options]", "", "Commands:"];
      for (const c of ctx.commands) lines.push(`  ${c.usage.padEnd(50)} ${c.summary}`);
      lines.push("", SELECTION, "", "Global options:", ...globalFlagHelp(), "", "Run `vibecal help <command>` for details, `vibecal commands --json` for a machine-readable spec.");
      return ctx.print({ commands: ctx.commands.map(describeCommand) }, lines);
    },
  }),
  defineCommand({
    name: "commands",
    summary: "List every command with args and flags (use --json for agents)",
    run(ctx) {
      const spec = { globalFlags: Object.entries(GLOBAL_FLAGS).map(([name, s]) => ({ name: `--${name}`, ...s })), commands: ctx.commands.map(describeCommand) };
      ctx.print(spec, ctx.commands.map((c) => `vibecal ${c.usage}`));
    },
  }),
];
