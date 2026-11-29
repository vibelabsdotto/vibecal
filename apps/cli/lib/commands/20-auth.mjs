import { createClient } from "../client.mjs";
import { describeSelection, updateContext } from "../config.mjs";
import { ApiError, UsageError } from "../errors.mjs";
import { defineCommand } from "../registry.mjs";
import { readTokenFromStdin } from "../token-input.mjs";

function requireContext(ctx) {
  const selection = ctx.selection();
  if (!selection.context) {
    throw new UsageError(`Tokens are stored on a context. Run: vibecal context add <name> --url ${selection.url ?? "<url>"} first.`);
  }
  return selection;
}

export default [
  defineCommand({
    name: "auth login",
    summary: "Verify an API token (from Settings → API tokens) and store it on the context",
    usage: "auth login [--context <name>] --token-stdin",
    example: 'printf %s "$VIBECAL_TOKEN_VALUE" | vibecal auth login --context work --token-stdin',
    flags: { "token-stdin": { type: "boolean", required: true, description: "Read the token from stdin" } },
    async run(ctx) {
      const selection = requireContext(ctx);
      const token = await readTokenFromStdin();
      const me = await createClient(selection.url, token).get("/me");
      updateContext(selection.context.scope, selection.context.name, (entry) => ({ ...entry, token }));
      ctx.print(
        { ok: true, context: selection.context.name, url: selection.url, user: me },
        `Logged in to ${selection.url} as ${me.email} (@${me.username}). Token stored on context ${selection.context.name}.`,
      );
    },
  }),
  defineCommand({
    name: "auth logout",
    summary: "Remove the stored token from the context (does not revoke it on the server)",
    usage: "auth logout [--context <name>]",
    example: "vibecal auth logout --context work",
    run(ctx) {
      const selection = requireContext(ctx);
      const had = Boolean(selection.context.token);
      updateContext(selection.context.scope, selection.context.name, ({ token, ...entry }) => entry);
      ctx.print({ ok: true, context: selection.context.name, removed: had }, had ? `Removed token from context ${selection.context.name}.` : `Context ${selection.context.name} had no token.`);
    },
  }),
  defineCommand({
    name: "auth status",
    summary: "Show which instance and token are used and whether the token works",
    example: "vibecal auth status --json",
    run: async (ctx) => {
      const selection = ctx.selection();
      const info = describeSelection(selection);
      if (!selection.url || !selection.token) {
        process.exitCode = 1;
        return ctx.print({ ...info, authenticated: false }, ctx.keyValues([["instance", info.url ?? "(none)"], ["token", info.tokenSource], ["authenticated", "no"]]));
      }
      try {
        const me = await ctx.client().get("/me");
        ctx.print({ ...info, authenticated: true, user: me }, ctx.keyValues([["instance", info.url], ["context", info.context?.name ?? "-"], ["token", info.tokenSource], ["user", `${me.email} (@${me.username})`]]));
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        process.exitCode = 1;
        const reason = error.status === 401 ? "token rejected" : error.message;
        ctx.print({ ...info, authenticated: false, error: error.code }, ctx.keyValues([["instance", info.url], ["token", info.tokenSource], ["authenticated", `no (${reason})`]]));
      }
    },
  }),
];
