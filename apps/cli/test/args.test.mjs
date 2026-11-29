import assert from "node:assert/strict";
import { test } from "node:test";
import { parseArgs } from "../lib/args.mjs";
import { UsageError } from "../lib/errors.mjs";
import { bindArguments, defineCommand, matchCommand } from "../lib/registry.mjs";

const booleans = new Set(["json", "help", "token-stdin"]);

test("flags anywhere, = and space values, booleans never consume operands", () => {
  const { positionals, flags } = parseArgs(["--json", "context", "add", "prod", "--url=https://a.example", "--scope", "local"], booleans);
  assert.deepEqual(positionals, ["context", "add", "prod"]);
  assert.deepEqual({ ...flags }, { json: true, url: "https://a.example", scope: "local" });
  assert.deepEqual(parseArgs(["auth", "login", "--token-stdin", "extra"], booleans).positionals, ["auth", "login", "extra"]);
});

test("-- ends flag parsing, -h means --help", () => {
  assert.deepEqual(parseArgs(["a", "--", "--b"], booleans).positionals, ["a", "--b"]);
  assert.equal(parseArgs(["-h"], booleans).flags.help, true);
});

test("usage errors for missing values, repeats and short flags", () => {
  assert.throws(() => parseArgs(["--url"], booleans), UsageError);
  assert.throws(() => parseArgs(["--url", "--json"], booleans), UsageError);
  assert.throws(() => parseArgs(["--json", "--json"], booleans), UsageError);
  assert.throws(() => parseArgs(["-x"], booleans), UsageError);
  assert.throws(() => parseArgs(["--json=yes"], booleans), UsageError);
});

test("longest command match and argument binding", () => {
  const commands = [
    defineCommand({ name: "context", run() {} }),
    defineCommand({ name: "context add", args: [{ name: "name", required: true }], flags: { url: { type: "string", required: true } }, run() {} }),
  ];
  const command = matchCommand(commands, ["context", "add", "prod"]);
  assert.equal(command.name, "context add");
  assert.deepEqual(bindArguments(command, { url: "https://a.example" }, ["prod"]), { name: "prod" });
  assert.throws(() => bindArguments(command, {}, ["prod"]), /Missing --url/);
  assert.throws(() => bindArguments(command, { url: "x" }, []), /Missing <name>/);
  assert.throws(() => bindArguments(command, { url: "x", nope: "1" }, ["prod"]), /Unknown option --nope/);
  assert.throws(() => bindArguments(command, { url: "x" }, ["prod", "extra"]), /Unexpected argument/);
});
