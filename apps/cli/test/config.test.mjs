import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { TOKEN, cli, sandbox } from "./helpers.mjs";

let box;
beforeEach(() => (box = sandbox()));
afterEach(() => box.cleanup());

const global = () => path.join(box.home, ".config", "vibecal", "config.json");
const local = () => path.join(box.cwd, ".vibecal", "config.json");

test("context add stores 0600 files, first context becomes current", async () => {
  const res = await cli(box, ["context", "add", "prod", "--url", "https://cal.example.com/", "--json"]);
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(res.json, { name: "prod", url: "https://cal.example.com", scope: "global", current: true });
  assert.equal(fs.statSync(global()).mode & 0o777, 0o600);
  assert.equal(fs.statSync(path.dirname(global())).mode & 0o777, 0o700);
  const config = JSON.parse(fs.readFileSync(global(), "utf8"));
  assert.equal(config.current, "prod");

  await cli(box, ["context", "add", "dev", "--url", "http://localhost:3040", "--scope", "local"]);
  assert.equal(fs.readFileSync(path.join(path.dirname(local()), ".gitignore"), "utf8"), "*\n");
  const list = await cli(box, ["context", "list", "--json"]);
  assert.deepEqual(list.json.contexts.map((c) => [c.name, c.scope, c.current]), [["dev", "local", true], ["prod", "global", true]]);
});

test("selection order: --context/--instance > VIBECAL_INSTANCE > local > global", async () => {
  await cli(box, ["context", "add", "prod", "--url", "https://prod.example"]);
  let status = await cli(box, ["auth", "status", "--json"]);
  assert.equal(status.json.source, "global");
  assert.equal(status.json.url, "https://prod.example");

  await cli(box, ["context", "add", "dev", "--url", "http://localhost:3040", "--scope", "local"]);
  status = await cli(box, ["auth", "status", "--json"]);
  assert.equal(status.json.source, "local");
  assert.equal(status.json.url, "http://localhost:3040");

  status = await cli(box, ["auth", "status", "--json"], { env: { VIBECAL_INSTANCE: "https://env.example" } });
  assert.equal(status.json.source, "env:VIBECAL_INSTANCE");

  status = await cli(box, ["auth", "status", "--json", "--context", "prod"], { env: { VIBECAL_INSTANCE: "https://env.example" } });
  assert.equal(status.json.source, "flag:context");
  assert.equal(status.json.url, "https://prod.example");

  status = await cli(box, ["auth", "status", "--json", "--instance", "https://prod.example"]);
  assert.deepEqual([status.json.source, status.json.context.name], ["flag:instance", "prod"]);

  const both = await cli(box, ["auth", "status", "--context", "prod", "--instance", "https://x.example"]);
  assert.equal(both.code, 2);
});

test("VIBECAL_TOKEN wins over the stored token and is never printed", async () => {
  await cli(box, ["context", "add", "prod", "--url", "https://prod.example"]);
  const status = await cli(box, ["auth", "status", "--json", "--context", "prod"], { env: { VIBECAL_TOKEN: TOKEN, VIBECAL_INSTANCE: "http://127.0.0.1:9" } });
  assert.equal(status.json.tokenSource, "env:VIBECAL_TOKEN");
  assert.ok(!status.stdout.includes(TOKEN));
});

test("context use and remove", async () => {
  await cli(box, ["context", "add", "a", "--url", "https://a.example"]);
  await cli(box, ["context", "add", "b", "--url", "https://b.example"]);
  assert.equal((await cli(box, ["context", "use", "b"])).code, 0);
  assert.equal(JSON.parse(fs.readFileSync(global(), "utf8")).current, "b");
  assert.equal((await cli(box, ["context", "remove", "b"])).code, 0);
  assert.equal(JSON.parse(fs.readFileSync(global(), "utf8")).current, null);
  assert.equal((await cli(box, ["context", "use", "missing"])).code, 2);
});
