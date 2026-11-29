import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CliError, UsageError } from "./errors.mjs";
import { readJsonFile, writeJsonFile } from "./files.mjs";

export const SCOPES = ["local", "global"];
export const TOKEN_PATTERN = /^vcal_[0-9a-f]{48}$/;
const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

/** `~/.config/vibecal/config.json` (global) and `./.vibecal/config.json` (local). */
export function configPath(scope) {
  if (scope === "global") return path.join(os.homedir(), ".config", "vibecal", "config.json");
  if (scope === "local") return path.join(process.cwd(), ".vibecal", "config.json");
  throw new UsageError("--scope must be local or global.");
}

/** `{ current: string|null, contexts: { [name]: { url, token? } } }` */
export function loadScope(scope) {
  const file = configPath(scope);
  const data = readJsonFile(file) ?? {};
  const contexts = data.contexts ?? {};
  if (typeof contexts !== "object" || Array.isArray(contexts)) throw new CliError(`Invalid contexts in ${file}.`, "config_error");
  for (const [name, entry] of Object.entries(contexts)) {
    if (!entry || typeof entry.url !== "string") throw new CliError(`Context ${name} in ${file} has no url.`, "config_error");
    if (entry.token !== undefined && !TOKEN_PATTERN.test(entry.token)) throw new CliError(`Context ${name} in ${file} has an invalid token.`, "config_error");
  }
  return { current: typeof data.current === "string" ? data.current : null, contexts };
}

export function saveScope(scope, config) {
  const file = configPath(scope);
  writeJsonFile(file, { current: config.current ?? null, contexts: config.contexts });
  if (scope === "local") {
    const ignore = path.join(path.dirname(file), ".gitignore");
    if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, "*\n", { mode: 0o600 });
  }
}

export function validateName(name) {
  if (typeof name !== "string" || !NAME_PATTERN.test(name)) {
    throw new UsageError("Context names use 1-64 letters, digits, _ or -, starting with a letter or digit.");
  }
  return name;
}

/** Instance URLs are web origins (http/https, no path, query or credentials). */
export function normalizeUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new UsageError(`Invalid instance URL: ${value}`);
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== "/") {
    throw new UsageError("Instance URL must be an http(s) origin like https://cal.example.com");
  }
  return url.origin;
}

/** Context by name, local first. */
export function findContext(name) {
  for (const scope of SCOPES) {
    const config = loadScope(scope);
    if (Object.hasOwn(config.contexts, name)) return { name, scope, ...config.contexts[name] };
  }
  return null;
}

function contextForUrl(url) {
  for (const scope of SCOPES) {
    const config = loadScope(scope);
    for (const [name, entry] of Object.entries(config.contexts)) {
      if (entry.url === url) return { name, scope, ...entry };
    }
  }
  return null;
}

/**
 * Instance selection (contract §9): `--context` / `--instance` (exclusive)
 * > VIBECAL_INSTANCE > local current context > global current context.
 * Token: VIBECAL_TOKEN > token stored on the selected context.
 */
export function resolveSelection(flags = {}, env = process.env) {
  if (flags.context !== undefined && flags.instance !== undefined) throw new UsageError("--context and --instance are mutually exclusive.");
  let selection;
  if (flags.context !== undefined) {
    const context = findContext(validateName(flags.context));
    if (!context) throw new UsageError(`Unknown context: ${flags.context}. See: vibecal context list`);
    selection = { source: "flag:context", url: context.url, context };
  } else if (flags.instance !== undefined) {
    const url = normalizeUrl(flags.instance);
    selection = { source: "flag:instance", url, context: contextForUrl(url) };
  } else if (env.VIBECAL_INSTANCE) {
    const url = normalizeUrl(env.VIBECAL_INSTANCE);
    selection = { source: "env:VIBECAL_INSTANCE", url, context: contextForUrl(url) };
  } else {
    selection = { source: "none", url: null, context: null };
    for (const scope of SCOPES) {
      const config = loadScope(scope);
      if (!config.current) continue;
      const context = findContext(config.current);
      if (!context) throw new CliError(`Current ${scope} context "${config.current}" does not exist. Run: vibecal context use <name>`, "config_error");
      selection = { source: scope, url: context.url, context };
      break;
    }
  }
  const token = env.VIBECAL_TOKEN ? env.VIBECAL_TOKEN : selection.context?.token;
  const tokenSource = env.VIBECAL_TOKEN ? "env:VIBECAL_TOKEN" : selection.context?.token ? `context:${selection.context.name}` : "none";
  return { ...selection, token: token ?? null, tokenSource };
}

/** Selection without secrets, for output. */
export function describeSelection(selection) {
  return {
    source: selection.source,
    url: selection.url,
    context: selection.context ? { name: selection.context.name, scope: selection.context.scope } : null,
    tokenSource: selection.tokenSource,
  };
}

export function updateContext(scope, name, update) {
  const config = loadScope(scope);
  if (!Object.hasOwn(config.contexts, name)) throw new UsageError(`Context ${name} not found in ${scope} config.`);
  config.contexts[name] = update({ ...config.contexts[name] });
  saveScope(scope, config);
  return config.contexts[name];
}
