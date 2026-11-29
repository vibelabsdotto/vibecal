import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
function sources(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(file);
    return /\.(mjs|js)$/.test(entry.name) ? [file] : [];
  });
}
const files = ["bin", "lib", "scripts", "test"].flatMap((dir) => sources(path.join(root, dir))).sort();
for (const file of files) {
  const check = spawnSync(process.execPath, ["--check", file], { stdio: "inherit" });
  if (check.status !== 0) process.exit(check.status ?? 1);
}
const { loadCommands } = await import("../lib/run.mjs");
const commands = await loadCommands();
console.log(`Checked ${files.length} sources, loaded ${commands.length} commands.`);
