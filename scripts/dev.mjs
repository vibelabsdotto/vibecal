import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const envFile = fileURLToPath(new URL("../.env", import.meta.url));
const target = process.argv[2];

if (target !== "api" && target !== "web") {
  console.error("Usage: node scripts/dev.mjs api|web");
  process.exit(2);
}

if (existsSync(envFile)) process.loadEnvFile(envFile);

const defaults = {
  NODE_ENV: "development",
  HOST: "localhost",
  WEB_URL: "http://localhost:3040",
  BETTER_AUTH_URL: "http://localhost:3040",
  API_URL: "http://localhost:3140",
  NEXT_PUBLIC_WEB_URL: "http://localhost:3040",
};
for (const [name, value] of Object.entries(defaults)) {
  if (!process.env[name]) process.env[name] = value;
}

const apiPort = process.env.PORT || "3140";
const webPort = process.env.WEB_PORT || "3040";

const command =
  target === "api"
    ? ["run", "start:dev", "--workspace", "apps/api"]
    : ["run", "dev", "--workspace", "apps/web", "--", "--hostname", process.env.HOST, "--port", webPort];

const env = { ...process.env };
if (target === "api") env.PORT = apiPort;
else delete env.PORT;

const child = spawn(process.platform === "win32" ? "npm.cmd" : "npm", command, { cwd: root, env, stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 0);
});
