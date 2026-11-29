import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createFakeApi } from "./fake-api.mjs";

const BIN = fileURLToPath(new URL("../bin/vibecal.js", import.meta.url));

/** Fresh HOME and working directory so tests never touch real config. */
export function sandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibecal-cli-"));
  const home = path.join(root, "home");
  const cwd = path.join(root, "work");
  fs.mkdirSync(home);
  fs.mkdirSync(cwd);
  return { root, home, cwd, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

/** Runs the CLI as a subprocess. Resolves `{ code, stdout, stderr, json }`. */
export function cli(box, args, { stdin, env = {} } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [BIN, ...args], {
      cwd: box.cwd,
      env: { PATH: process.env.PATH, HOME: box.home, ...env },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", reject);
    child.on("close", (code) => {
      let json;
      try {
        json = JSON.parse(stdout);
      } catch {
        json = undefined;
      }
      resolve({ code, stdout, stderr, json });
    });
    child.stdin.end(stdin ?? "");
  });
}

export const TOKEN = `vcal_${"ab".repeat(24)}`;
export const ME = {
  id: "u1",
  name: "Ada",
  email: "ada@example.com",
  username: "ada",
  role: "admin",
  timeZone: "Europe/Berlin",
  locale: "de",
  timeFormat: 24,
  weekStart: 1,
  googleConnected: false,
};

/**
 * Fake VibeCal web origin on a random port: /api/health plus the contract API
 * from fake-api.mjs. `requests` records method, url, authorization and body;
 * `state` is the mutable in-memory data.
 */
export async function fakeInstance() {
  const requests = [];
  let url;
  const api = createFakeApi({ token: TOKEN, me: ME, origin: () => url });
  const server = http.createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : undefined;
    requests.push({ method: req.method, url: req.url, authorization: req.headers.authorization, body });
    const result = api.handle(req.method, req.url, body, req.headers.authorization);
    if (result.status === 204) {
      res.writeHead(204);
      return res.end();
    }
    res.writeHead(result.status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(result.body));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${server.address().port}`;
  return { url, requests, state: api.state, close: () => new Promise((resolve) => server.close(resolve)) };
}
