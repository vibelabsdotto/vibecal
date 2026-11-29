import { defineCommand } from "../registry.mjs";

const day = (iso) => (iso ? iso.slice(0, 16).replace("T", " ") : "never");

export default [
  defineCommand({
    name: "tokens list",
    summary: "List API tokens (prefix only, never the token)",
    example: "vibecal tokens list",
    async run(ctx) {
      const data = await ctx.client().get("/tokens");
      ctx.print(data, ctx.table(data.items, [
        { key: "name", label: "NAME" },
        { key: "prefix", label: "PREFIX" },
        { key: "createdAt", label: "CREATED (UTC)", format: day },
        { key: "lastUsedAt", label: "LAST USED (UTC)", format: day },
        { key: "id", label: "ID" },
      ]));
    },
  }),
  defineCommand({
    name: "tokens create",
    summary: "Create an API token; prints the token once (store it in a secret manager)",
    usage: "tokens create --name <n>",
    example: 'vibecal tokens create --name "ci agent" --json',
    flags: { name: { type: "string", required: true, description: "What the token is for" } },
    async run(ctx) {
      const data = await ctx.client().post("/tokens", { name: ctx.flags.name });
      ctx.printSecret(data, [
        `Created token "${data.item.name}" (${data.item.prefix}…). It is shown only this once:`,
        "",
        data.token,
        "",
        'Use it with: printf %s "$TOKEN" | vibecal auth login --token-stdin',
      ]);
    },
  }),
  defineCommand({
    name: "tokens revoke",
    summary: "Revoke an API token (clients using it stop working)",
    usage: "tokens revoke <id> --yes",
    example: "vibecal tokens revoke 0b6c3f9e-8a1d-4c2b-9e7f-5a4d3c2b1a09 --yes",
    destructive: true,
    args: [{ name: "id", required: true, description: "Token id (see tokens list)" }],
    async run(ctx) {
      const client = ctx.client();
      const { items } = await client.get("/tokens");
      const token = items.find((t) => t.id === ctx.args.id);
      const own = Boolean(token && ctx.selection().token?.startsWith(token.prefix));
      const warning = own ? " This is the token this CLI is using." : "";
      await ctx.confirm(`Revoke token ${token ? `"${token.name}" (${token.prefix}…)` : ctx.args.id}?${warning}`);
      await client.delete(`/tokens/${encodeURIComponent(ctx.args.id)}`);
      ctx.print({ revoked: true, id: ctx.args.id }, `Revoked token ${token?.name ?? ctx.args.id}.${own ? " The CLI token no longer works; log in with a new one." : ""}`);
    },
  }),
];
