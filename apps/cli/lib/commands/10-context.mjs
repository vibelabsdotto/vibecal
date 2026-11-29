import { UsageError } from "../errors.mjs";
import { SCOPES, findContext, loadScope, normalizeUrl, saveScope, validateName } from "../config.mjs";
import { defineCommand } from "../registry.mjs";

const scopeFlag = { type: "string", choices: SCOPES, description: "local (./.vibecal) or global (~/.config/vibecal)" };

export default [
  defineCommand({
    name: "context add",
    summary: "Add a named instance (the web origin); the first context of a scope becomes current",
    usage: "context add <name> --url <url> [--scope local|global]",
    example: "vibecal context add work --url https://cal.example.com --scope global",
    args: [{ name: "name", required: true }],
    flags: { url: { type: "string", required: true, description: "Web origin, e.g. https://cal.example.com" }, scope: { ...scopeFlag, description: "Where to store it (default global)" } },
    run(ctx) {
      const name = validateName(ctx.args.name);
      const scope = ctx.flags.scope ?? "global";
      const url = normalizeUrl(ctx.flags.url);
      const config = loadScope(scope);
      if (Object.hasOwn(config.contexts, name)) throw new UsageError(`Context ${name} already exists in ${scope} config.`);
      config.contexts[name] = { url };
      if (!config.current) config.current = name;
      saveScope(scope, config);
      ctx.print({ name, url, scope, current: config.current === name }, `Added context ${name} (${url}) to ${scope} config${config.current === name ? ", now current" : ""}.`);
    },
  }),
  defineCommand({
    name: "context use",
    summary: "Make a context current",
    usage: "context use <name> [--scope local|global]",
    example: "vibecal context use work",
    args: [{ name: "name", required: true }],
    flags: { scope: { ...scopeFlag, description: "Which config records the choice (default: where the context lives)" } },
    run(ctx) {
      const name = validateName(ctx.args.name);
      const context = findContext(name);
      if (!context) throw new UsageError(`Unknown context: ${name}. See: vibecal context list`);
      const scope = ctx.flags.scope ?? context.scope;
      const config = loadScope(scope);
      config.current = name;
      saveScope(scope, config);
      ctx.print({ name, url: context.url, scope }, `Using context ${name} (${context.url}) in ${scope} config.`);
    },
  }),
  defineCommand({
    name: "context list",
    summary: "List contexts of both scopes",
    example: "vibecal context list --json",
    run(ctx) {
      const contexts = SCOPES.flatMap((scope) => {
        const config = loadScope(scope);
        return Object.entries(config.contexts).map(([name, entry]) => ({ name, url: entry.url, scope, current: config.current === name, hasToken: Boolean(entry.token) }));
      });
      ctx.print({ contexts }, ctx.table(contexts, [
        { key: "current", label: "", format: (v) => (v ? "*" : "") },
        { key: "name", label: "NAME" },
        { key: "url", label: "URL" },
        { key: "scope", label: "SCOPE" },
        { key: "hasToken", label: "TOKEN", format: (v) => (v ? "stored" : "-") },
      ]));
    },
  }),
  defineCommand({
    name: "context remove",
    summary: "Remove a context and its stored token",
    usage: "context remove <name> [--scope local|global]",
    example: "vibecal context remove work --scope global",
    args: [{ name: "name", required: true }],
    flags: { scope: scopeFlag },
    run(ctx) {
      const name = validateName(ctx.args.name);
      const scope = ctx.flags.scope ?? findContext(name)?.scope;
      if (!scope) throw new UsageError(`Unknown context: ${name}.`);
      const config = loadScope(scope);
      if (!Object.hasOwn(config.contexts, name)) throw new UsageError(`Context ${name} not found in ${scope} config.`);
      delete config.contexts[name];
      if (config.current === name) config.current = null;
      saveScope(scope, config);
      ctx.print({ name, scope, removed: true }, `Removed context ${name} from ${scope} config.`);
    },
  }),
];
