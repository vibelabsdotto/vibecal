import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
  timeZone: "Europe/Berlin",
  locale: "de",
  timeFormat: 24,
  weekStart: 1,
  googleConnected: false,
};

/** Minimal fake VibeCal web origin: /api/health, /api/v1/me, /api/v1/google. */
export async function fakeInstance() {
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push({ method: req.method, url: req.url, authorization: req.headers.authorization });
    const send = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (req.url === "/api/health") return send(200, { ok: true, db: true });
    const authed = req.headers.authorization === `Bearer ${TOKEN}`;
    if (!authed) return send(401, { error: "unauthorized", message: "Authentication required" });
    if (req.url === "/api/v1/me") return send(200, ME);
    if (req.url === "/api/v1/google") return send(200, { connected: false, status: null, email: null, targetCalendarId: null, calendars: [] });
    return send(404, { error: "not_found", message: "Not found" });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  return { url, requests, close: () => new Promise((resolve) => server.close(resolve)) };
}
