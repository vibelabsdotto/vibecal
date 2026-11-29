import { UsageError } from "../errors.mjs";
import { defineCommand } from "../registry.mjs";
import { assertTimeZone } from "../time.mjs";

function meText(ctx, me) {
  return ctx.keyValues([
    ["name", me.name],
    ["email", me.email],
    ["username", me.username],
    ["timeZone", me.timeZone],
    ["locale", me.locale],
    ["timeFormat", `${me.timeFormat}h`],
    ["weekStart", me.weekStart === 0 ? "Sunday" : "Monday"],
    ["google", me.googleConnected ? "connected" : "not connected"],
  ]);
}

export default [
  defineCommand({
    name: "me",
    summary: "Show the authenticated user",
    example: "vibecal me --json",
    async run(ctx) {
      const me = await ctx.client().get("/me");
      ctx.print(me, meText(ctx, me));
    },
  }),
  defineCommand({
    name: "me update",
    summary: "Change profile settings (only the given fields change)",
    usage: "me update [--name <n>] [--username <u>] [--timezone <tz>] [--locale de|en] [--time-format 12|24] [--week-start 0|1]",
    example: "vibecal me update --timezone Europe/Berlin --time-format 24",
    flags: {
      name: { type: "string", description: "Display name" },
      username: { type: "string", description: "Public username (booking URLs change with it)" },
      timezone: { type: "string", description: "IANA time zone, e.g. Europe/Berlin" },
      locale: { type: "string", choices: ["de", "en"], description: "Language" },
      "time-format": { type: "string", choices: ["12", "24"], description: "Clock format" },
      "week-start": { type: "string", choices: ["0", "1"], description: "0 = Sunday, 1 = Monday" },
    },
    async run(ctx) {
      const f = ctx.flags;
      const body = {};
      if (f.name !== undefined) body.name = f.name;
      if (f.username !== undefined) body.username = f.username;
      if (f.timezone !== undefined) body.timeZone = assertTimeZone(f.timezone);
      if (f.locale !== undefined) body.locale = f.locale;
      if (f["time-format"] !== undefined) body.timeFormat = Number(f["time-format"]);
      if (f["week-start"] !== undefined) body.weekStart = Number(f["week-start"]);
      if (!Object.keys(body).length) throw new UsageError("Nothing to change. Pass at least one of --name, --username, --timezone, --locale, --time-format, --week-start.");
      const me = await ctx.client().patch("/me", body);
      ctx.print(me, meText(ctx, me));
    },
  }),
];
