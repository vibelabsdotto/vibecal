import { UsageError } from "../errors.mjs";
import { defineCommand } from "../registry.mjs";

function calendarRows(status) {
  return status.calendars.map((c) => ({ ...c, target: c.id === status.targetCalendarId }));
}

function calendarTable(ctx, status) {
  return ctx.table(calendarRows(status), [
    { key: "target", label: "TARGET", format: (v) => (v ? "*" : "") },
    { key: "checkConflicts", label: "CONFLICTS", format: (v) => (v ? "yes" : "-") },
    { key: "summary", label: "CALENDAR" },
    { key: "accessRole", label: "ACCESS" },
    { key: "id", label: "ID" },
  ]);
}

function statusText(ctx, status) {
  if (!status.connected) return "Google Calendar: not connected. Run: vibecal google connect";
  const lines = [ctx.keyValues([
    ["google", status.status === "active" ? "connected" : "INVALID, reconnect with: vibecal google connect"],
    ["account", status.email],
    ["target", status.targetCalendarId],
    ["conflicts", status.calendars.filter((c) => c.checkConflicts).map((c) => c.summary).join(", ") || "-"],
  ])];
  return lines;
}

export default [
  defineCommand({
    name: "google status",
    summary: "Google Calendar connection: account, status, target and conflict calendars",
    example: "vibecal google status --json",
    async run(ctx) {
      const status = await ctx.client().get("/google");
      ctx.print(status, statusText(ctx, status));
    },
  }),
  defineCommand({
    name: "google connect",
    summary: "Print the Google OAuth URL; open it in a browser signed in as the same user",
    example: "vibecal google connect",
    async run(ctx) {
      const data = await ctx.client().post("/google/connect");
      ctx.print(data, [
        "Open this URL in a browser where you are signed in to VibeCal as the same user (valid 10 minutes):",
        "",
        data.url,
        "",
        "Then check: vibecal google status",
      ]);
    },
  }),
  defineCommand({
    name: "google calendars",
    summary: "List the connected account's calendars (* = target for new events)",
    example: "vibecal google calendars",
    async run(ctx) {
      const status = await ctx.client().get("/google");
      ctx.print(status, status.connected ? calendarTable(ctx, status) : statusText(ctx, status));
    },
  }),
  defineCommand({
    name: "google set",
    summary: "Choose the target calendar and the calendars checked for conflicts",
    usage: "google set [--target <calendarId>] [--conflicts <id1,id2>|none]",
    example: "vibecal google set --target primary --conflicts primary,team@group.calendar.google.com",
    flags: {
      target: { type: "string", description: "Calendar that receives new events (needs owner or writer access)" },
      conflicts: { type: "string", description: "Comma-separated calendar ids whose busy times block slots; 'none' = only the primary" },
    },
    async run(ctx) {
      const body = {};
      if (ctx.flags.target !== undefined) body.targetCalendarId = ctx.flags.target;
      if (ctx.flags.conflicts !== undefined) {
        const value = ctx.flags.conflicts.trim();
        body.conflictCalendarIds = value === "" || value === "none" ? [] : value.split(",").map((id) => id.trim()).filter(Boolean);
      }
      if (!Object.keys(body).length) throw new UsageError("Pass --target and/or --conflicts.");
      const status = await ctx.client().patch("/google", body);
      ctx.print(status, [...statusText(ctx, status), "", calendarTable(ctx, status)]);
    },
  }),
  defineCommand({
    name: "google sync",
    summary: "Re-read the calendar list from Google",
    example: "vibecal google sync",
    async run(ctx) {
      const status = await ctx.client().post("/google/sync-calendars");
      ctx.print(status, calendarTable(ctx, status));
    },
  }),
  defineCommand({
    name: "google disconnect",
    summary: "Disconnect Google Calendar (revokes access; existing bookings stay, nobody can book until reconnected)",
    usage: "google disconnect --yes",
    example: "vibecal google disconnect --yes",
    destructive: true,
    async run(ctx) {
      await ctx.confirm("Disconnect Google Calendar? Your booking pages stop offering slots until you reconnect.");
      await ctx.client().delete("/google");
      ctx.print({ disconnected: true }, "Google Calendar disconnected.");
    },
  }),
];
