import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { parseArgs } from "../lib/args.mjs";
import { bindArguments, matchCommand } from "../lib/registry.mjs";
import { booleanFlags, loadCommands } from "../lib/run.mjs";
import { cli, sandbox } from "./helpers.mjs";

const CONTRACT_COMMANDS = [
  "context add", "context use", "context list", "context remove",
  "auth login", "auth logout", "auth status", "health", "doctor", "me", "me update",
  "event-types list", "event-types get", "event-types create", "event-types update", "event-types delete",
  "schedules list", "schedules get", "schedules create", "schedules delete", "schedules set-hours", "schedules set-timezone",
  "schedules set-default", "schedules override", "schedules clear-override", "slots",
  "bookings list", "bookings get", "bookings cancel", "bookings create", "bookings reschedule",
  "google status", "google connect", "google calendars", "google set", "google sync", "google disconnect",
  "tokens list", "tokens create", "tokens revoke",
  "admin users list", "admin users create", "admin users update", "admin users delete", "admin settings get", "admin settings set",
  "help", "commands",
];
const DESTRUCTIVE = ["event-types delete", "schedules delete", "bookings cancel", "google disconnect", "tokens revoke", "admin users delete"];

/** Minimal shell word splitting for examples ('…', "…", plain words). */
function words(line) {
  return [...line.matchAll(/'([^']*)'|"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
}

let commands;
let box;
before(async () => {
  commands = await loadCommands();
  box = sandbox();
});
after(() => box.cleanup());

test("every contract command is registered", () => {
  const names = commands.map((c) => c.name);
  for (const name of CONTRACT_COMMANDS) assert.ok(names.includes(name), `missing ${name}`);
  assert.deepEqual(commands.filter((c) => c.destructive).map((c) => c.name).sort(), [...DESTRUCTIVE].sort());
});

test("every command has a summary and an example that parses to that command", () => {
  const booleans = booleanFlags(commands);
  for (const command of commands) {
    assert.ok(command.summary, `${command.name} needs a summary`);
    const line = command.example.slice(command.example.indexOf("vibecal "));
    assert.ok(line.startsWith("vibecal "), `${command.name}: example must invoke vibecal`);
    const { positionals, flags } = parseArgs(words(line).slice(1), booleans);
    const matched = matchCommand(commands, positionals);
    assert.equal(matched?.name, command.name, `example of ${command.name} runs ${matched?.name}`);
    assert.doesNotThrow(() => bindArguments(matched, flags, positionals.slice(matched.name.split(" ").length)), command.example);
  }
});

test("commands --json is generated from the registry and complete", async () => {
  const res = await cli(box, ["commands", "--json"]);
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(res.json.commands.map((c) => c.name), commands.map((c) => c.name));
  assert.deepEqual(Object.keys(res.json.exitCodes), ["0", "1", "2"]);
  for (const spec of res.json.commands) {
    assert.ok(spec.description && spec.usage.startsWith("vibecal ") && spec.example.includes("vibecal "), spec.name);
    for (const flag of spec.flags) {
      assert.ok(["string", "boolean", "integer"].includes(flag.type), `${spec.name} ${flag.name}`);
      assert.ok("default" in flag && "required" in flag, `${spec.name} ${flag.name}`);
    }
    if (DESTRUCTIVE.includes(spec.name)) assert.ok(spec.destructive && spec.flags.some((f) => f.name === "--yes"), spec.name);
  }
  const slots = res.json.commands.find((c) => c.name === "slots");
  assert.equal(slots.flags.find((f) => f.name === "--from").default, "today");
  const list = res.json.commands.find((c) => c.name === "bookings list");
  assert.deepEqual(list.flags.find((f) => f.name === "--status").choices, ["upcoming", "past", "cancelled"]);
});

test("README and llms.txt mention every command", () => {
  for (const file of ["README.md", "llms.txt"]) {
    const text = fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    for (const command of commands) assert.ok(text.includes(`vibecal ${command.name}`) || text.includes(`\`${command.name}`), `${file} lacks ${command.name}`);
  }
});

test("every vibecal invocation in README and SKILL code blocks parses", () => {
  const booleans = booleanFlags(commands);
  for (const file of ["README.md", "../../skills/vibecal/SKILL.md"]) {
    const text = fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    const blocks = [...text.matchAll(/```sh\n([\s\S]*?)```/g)].map((m) => m[1]);
    let checked = 0;
    for (const line of blocks.join("\n").split("\n")) {
      const at = line.search(/\bvibecal /);
      if (at === -1) continue;
      const invocation = line.slice(at).split(/\s+#|\s\|\s/)[0];
      const { positionals, flags } = parseArgs(words(invocation).slice(1), booleans);
      const command = matchCommand(commands, positionals);
      assert.ok(command, `${file}: ${invocation}`);
      assert.doesNotThrow(() => bindArguments(command, flags, positionals.slice(command.name.split(" ").length)), `${file}: ${invocation}`);
      checked++;
    }
    assert.ok(checked > 10, `${file}: only ${checked} invocations found`);
  }
});

test("help for a command shows usage, flags with defaults and the example", async () => {
  const res = await cli(box, ["help", "bookings", "list"]);
  assert.equal(res.code, 0, res.stderr);
  assert.match(res.stdout, /--status <upcoming\|past\|cancelled> \(default upcoming\)/);
  assert.match(res.stdout, /Example:\n {2}vibecal bookings list/);
  const destructive = await cli(box, ["tokens", "revoke", "--help"]);
  assert.match(destructive.stdout, /Destructive/);
});
