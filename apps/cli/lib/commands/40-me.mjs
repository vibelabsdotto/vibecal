import { defineCommand } from "../registry.mjs";

export default [
  defineCommand({
    name: "me",
    summary: "Show the authenticated user",
    async run(ctx) {
      const me = await ctx.client().get("/me");
      ctx.print(me, ctx.keyValues([
        ["name", me.name],
        ["email", me.email],
        ["username", me.username],
        ["timeZone", me.timeZone],
        ["locale", me.locale],
        ["timeFormat", `${me.timeFormat}h`],
        ["weekStart", me.weekStart === 0 ? "Sunday" : "Monday"],
        ["google", me.googleConnected ? "connected" : "not connected"],
      ]));
    },
  }),
];
