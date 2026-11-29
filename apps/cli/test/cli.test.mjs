import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { ME, TOKEN, cli, fakeInstance, sandbox } from "./helpers.mjs";

let box;
let instance;
before(async () => (instance = await fakeInstance()));
after(() => instance.close());
beforeEach(async () => {
  box = sandbox();
  await cli(box, ["context", "add", "test", "--url", instance.url]);
});
afterEach(() => box.cleanup());

test("health prints the API JSON with --json", async () => {
  const res = await cli(box, ["health", "--json"]);
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(res.json, { ok: true, db: true });
  assert.match((await cli(box, ["health"])).stdout, /healthy/);
});

test("auth login verifies the token via /me and stores it", async () => {
  const res = await cli(box, ["auth", "login", "--token-stdin"], { stdin: `${TOKEN}\n` });
  assert.equal(res.code, 0, res.stderr);
  assert.match(res.stdout, /ada@example.com/);
  assert.ok(!res.stdout.includes(TOKEN));
  const config = JSON.parse(fs.readFileSync(path.join(box.home, ".config", "vibecal", "config.json"), "utf8"));
  assert.equal(config.contexts.test.token, TOKEN);

  const me = await cli(box, ["me", "--json"]);
  assert.deepEqual(me.json, ME);
  assert.equal(instance.requests.at(-1).authorization, `Bearer ${TOKEN}`);

  const logout = await cli(box, ["auth", "logout", "--json"]);
  assert.equal(logout.json.removed, true);
  const after = await cli(box, ["me", "--json"]);
  assert.equal(after.code, 2);
  assert.equal(after.json.error, "usage_error");
});

test("rejected and malformed tokens are not stored", async () => {
  const wrong = await cli(box, ["auth", "login", "--token-stdin", "--json"], { stdin: `vcal_${"0".repeat(48)}` });
  assert.equal(wrong.code, 1);
  assert.deepEqual(wrong.json, { error: "unauthorized", message: "Authentication required" });
  const malformed = await cli(box, ["auth", "login", "--token-stdin"], { stdin: "nope" });
  assert.equal(malformed.code, 1);
  const config = JSON.parse(fs.readFileSync(path.join(box.home, ".config", "vibecal", "config.json"), "utf8"));
  assert.equal(config.contexts.test.token, undefined);
});

test("doctor reports every check and exits 1 without a token", async () => {
  const without = await cli(box, ["doctor", "--json"]);
  assert.equal(without.code, 1);
  assert.equal(without.json.health.ok, true);
  assert.equal(without.json.auth.error, "no_token");

  const ok = await cli(box, ["doctor", "--json"], { env: { VIBECAL_TOKEN: TOKEN } });
  assert.equal(ok.code, 0, ok.stdout);
  assert.deepEqual(ok.json.auth.user, { email: ME.email, username: ME.username });
  assert.equal(ok.json.google.connected, false);
});

test("usage errors exit 2, API errors exit 1, --json error shape", async () => {
  const usage = await cli(box, ["context", "add", "--json"]);
  assert.equal(usage.code, 2);
  assert.equal(usage.json.error, "usage_error");
  const unreachable = await cli(box, ["health", "--json", "--instance", "http://127.0.0.1:9"]);
  assert.equal(unreachable.code, 1);
  assert.equal(unreachable.json.error, "connection_error");
});

test("commands --json lists every command with flags", async () => {
  const res = await cli(box, ["commands", "--json"]);
  const names = res.json.commands.map((c) => c.name);
  for (const name of ["context add", "context use", "context list", "context remove", "auth login", "auth logout", "auth status", "health", "doctor", "me", "help"]) {
    assert.ok(names.includes(name), name);
  }
  const help = await cli(box, ["context", "add", "x", "--url", "y", "--help"]);
  assert.equal(help.code, 0);
  assert.match(help.stdout, /context add <name> --url <url>/);
});
