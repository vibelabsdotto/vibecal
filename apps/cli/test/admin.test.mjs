import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { TOKEN, cli, fakeInstance, sandbox } from "./helpers.mjs";

let box;
let instance;
let run;
beforeEach(async () => {
  box = sandbox();
  instance = await fakeInstance();
  run = (args, options = {}) => cli(box, args, { ...options, env: { VIBECAL_TOKEN: TOKEN, VIBECAL_INSTANCE: instance.url, ...options.env } });
});
afterEach(async () => {
  box.cleanup();
  await instance.close();
});

const last = (method) => instance.requests.filter((r) => r.method === method).at(-1);
const writes = () => instance.requests.filter((r) => r.method !== "GET");

test("admin users create sends name, email, role; password only from stdin", async () => {
  const plain = await run(["admin", "users", "create", "--name", "Grace", "--email", "Grace@Example.com", "--role", "user", "--json"]);
  assert.equal(plain.code, 0, plain.stderr);
  assert.deepEqual(last("POST").body, { name: "Grace", email: "Grace@Example.com", role: "user" });
  assert.equal(plain.json.hasPassword, false);

  const human = await run(["admin", "users", "create", "--name", "Linus", "--email", "linus@example.com", "--password-stdin"], { stdin: "a-long-password\n" });
  assert.equal(human.code, 0, human.stderr);
  assert.deepEqual(last("POST").body, { name: "Linus", email: "linus@example.com", password: "a-long-password" });
  assert.match(human.stdout, /Created user Linus <linus@example.com>/);
  assert.doesNotMatch(human.stdout + human.stderr, /a-long-password/);

  const short = await run(["admin", "users", "create", "--name", "X", "--email", "x@example.com", "--password-stdin", "--json"], { stdin: "short" });
  assert.equal(short.code, 1);
  assert.equal(short.json.error, "invalid_password");
  const flag = await run(["admin", "users", "create", "--name", "X", "--email", "x@example.com", "--password", "secret123"]);
  assert.equal(flag.code, 2);
  const role = await run(["admin", "users", "create", "--name", "X", "--email", "x@example.com", "--role", "owner"]);
  assert.equal(role.code, 2);

  const duplicate = await run(["admin", "users", "create", "--name", "Again", "--email", "grace@example.com", "--json"]);
  assert.equal(duplicate.code, 1);
  assert.equal(duplicate.json.error, "conflict");
});

test("admin users list prints a table or the API JSON", async () => {
  await run(["admin", "users", "create", "--name", "Grace", "--email", "grace@example.com"]);
  const json = await run(["admin", "users", "list", "--json"]);
  assert.equal(json.code, 0);
  assert.deepEqual(json.json.items.map((u) => [u.email, u.role]), [["ada@example.com", "admin"], ["grace@example.com", "user"]]);
  const human = await run(["admin", "users", "list"]);
  assert.match(human.stdout, /ROLE/);
  assert.match(human.stdout, /grace@example\.com\s+grace\s+user\s+none/);
});

test("admin users update and delete resolve an email to the id", async () => {
  const created = await run(["admin", "users", "create", "--name", "Grace", "--email", "grace@example.com", "--json"]);
  const id = created.json.id;
  const updated = await run(["admin", "users", "update", "GRACE@example.com", "--role", "admin", "--json"]);
  assert.equal(updated.code, 0, updated.stderr);
  assert.equal(last("PATCH").url, `/api/v1/admin/users/${id}`);
  assert.deepEqual(last("PATCH").body, { role: "admin" });
  const nothing = await run(["admin", "users", "update", id]);
  assert.equal(nothing.code, 2);
  const unknown = await run(["admin", "users", "update", "nobody@example.com", "--name", "X"]);
  assert.equal(unknown.code, 2);

  const before = writes().length;
  const refused = await run(["admin", "users", "delete", "grace@example.com"]);
  assert.equal(refused.code, 2);
  assert.equal(writes().length, before);
  const deleted = await run(["admin", "users", "delete", "grace@example.com", "--yes", "--json"]);
  assert.equal(deleted.code, 0, deleted.stderr);
  assert.deepEqual(deleted.json, { deleted: true, id });
  assert.equal(last("DELETE").url, `/api/v1/admin/users/${id}`);
});

test("admin settings get/set maps --signup to signupOpen", async () => {
  const closed = await run(["admin", "settings", "set", "--signup", "closed"]);
  assert.equal(closed.code, 0, closed.stderr);
  assert.deepEqual(last("PATCH").body, { signupOpen: false });
  assert.match(closed.stdout, /Public registration: closed/);
  const get = await run(["admin", "settings", "get", "--json"]);
  assert.deepEqual(get.json, { signupOpen: false });
  const bad = await run(["admin", "settings", "set", "--signup", "maybe"]);
  assert.equal(bad.code, 2);
});

test("a non-admin token gets forbidden with exit 1", async () => {
  instance.state.me.role = "user";
  const res = await run(["admin", "users", "list", "--json"]);
  assert.equal(res.code, 1);
  assert.equal(res.json.error, "forbidden");
});
