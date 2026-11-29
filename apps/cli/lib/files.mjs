import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { CliError } from "./errors.mjs";

/** Reads a JSON object file, or null when it does not exist. */
export function readJsonFile(file) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw new CliError(`Cannot read ${file}: ${error.code ?? error.message}`, "config_error");
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new CliError(`Invalid JSON in ${file}. Fix or remove the file.`, "config_error");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new CliError(`${file} must contain a JSON object.`, "config_error");
  }
  return data;
}

/** Atomic write with directory 0700 and file 0600 (the file can hold tokens). */
export function writeJsonFile(file, data) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.chmodSync(dir, 0o700);
  const temporary = path.join(dir, `.config-${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temporary, JSON.stringify(data, null, 2) + "\n", { mode: 0o600, flag: "wx" });
    fs.renameSync(temporary, file);
    fs.chmodSync(file, 0o600);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}
