import { UsageError } from "../errors.mjs";
import { WEEKDAY_FLAGS, clearOverrides, mergeWeeklyRules, parseIntervals, scheduleBody, setOverrides, summarizeRules, weekdayChanges, weeklyRows } from "../hours.mjs";
import { defineCommand } from "../registry.mjs";
import { resolveSchedule } from "../resolve.mjs";
import { assertDate, assertTimeZone, weekdayOf } from "../time.mjs";

const ID = { name: "id", required: true, description: "Schedule id, or 'default' for your default schedule" };
const DAY_FLAGS = Object.fromEntries(WEEKDAY_FLAGS.map((day) => [day, { type: "string", description: `${day[0].toUpperCase()}${day.slice(1)} hours, e.g. 09:00-12:00,13:00-17:00 or off` }]));
const DATE_FLAG = { type: "string", required: true, description: "YYYY-MM-DD in the schedule time zone; several dates comma-separated" };

function scheduleText(ctx, s) {
  const lines = [
    ctx.keyValues([["name", s.name], ["timeZone", s.timeZone], ["default", s.isDefault ? "yes" : "no"], ["id", s.id]]),
    "",
    ctx.table(weeklyRows(s.rules), [{ key: "day", label: "DAY" }, { key: "hours", label: "HOURS" }]),
  ];
  if (s.overrides.length) {
    const byDate = new Map();
    for (const o of s.overrides) byDate.set(o.date, [...(byDate.get(o.date) ?? []), o]);
    const rows = [...byDate].map(([date, rows]) => ({
      date: `${date} ${weekdayOf(date)}`,
      hours: rows.some((r) => r.start === null) ? "unavailable" : rows.map((r) => `${r.start}-${r.end}`).join(", "),
    }));
    lines.push("", ctx.table(rows, [{ key: "date", label: "OVERRIDE" }, { key: "hours", label: "HOURS" }]));
  }
  return lines;
}

function parseDates(value) {
  const dates = [...new Set(String(value).split(",").map((d) => d.trim()))];
  for (const date of dates) assertDate(date, "date");
  return dates;
}

async function replace(ctx, ref, change) {
  const client = ctx.client();
  const schedule = await resolveSchedule(client, ref);
  const body = change(schedule);
  return client.put(`/schedules/${schedule.id}`, body);
}

export default [
  defineCommand({
    name: "schedules list",
    summary: "List availability schedules",
    example: "vibecal schedules list",
    async run(ctx) {
      const data = await ctx.client().get("/schedules");
      ctx.print(data, ctx.table(data.items, [
        { key: "isDefault", label: "", format: (v) => (v ? "*" : "") },
        { key: "name", label: "NAME" },
        { key: "timeZone", label: "TIME ZONE" },
        { key: "rules", label: "HOURS", format: (v) => summarizeRules(v) },
        { key: "overrides", label: "OVERRIDES", format: (v) => String(new Set(v.map((o) => o.date)).size) },
        { key: "id", label: "ID" },
      ]));
    },
  }),
  defineCommand({
    name: "schedules get",
    summary: "Show a schedule: weekly hours and date overrides",
    usage: "schedules get <id|default>",
    example: "vibecal schedules get default",
    args: [ID],
    async run(ctx) {
      const schedule = await resolveSchedule(ctx.client(), ctx.args.id);
      ctx.print(schedule, scheduleText(ctx, schedule));
    },
  }),
  defineCommand({
    name: "schedules create",
    summary: "Create a schedule (time zone defaults to yours; hours default to Mon-Fri 09:00-17:00 unless weekday flags are given)",
    usage: "schedules create --name <n> [--timezone <tz>] [--default] [--mon 09:00-17:00 …]",
    example: 'vibecal schedules create --name "Mornings" --mon 08:00-12:00 --tue 08:00-12:00',
    flags: {
      name: { type: "string", required: true, description: "Schedule name" },
      timezone: { type: "string", description: "IANA time zone (default: your profile time zone)" },
      default: { type: "boolean", description: "Make it the default schedule" },
      ...DAY_FLAGS,
    },
    async run(ctx) {
      const given = weekdayChanges(ctx.flags);
      const changes = given.size ? given : new Map([1, 2, 3, 4, 5].map((weekday) => [weekday, [{ start: "09:00", end: "17:00" }]]));
      const timeZone = assertTimeZone(ctx.flags.timezone ?? (await ctx.me()).timeZone);
      const body = { name: ctx.flags.name, timeZone, isDefault: ctx.flags.default === true, rules: mergeWeeklyRules([], changes), overrides: [] };
      const schedule = await ctx.client().post("/schedules", body);
      ctx.print(schedule, scheduleText(ctx, schedule));
    },
  }),
  defineCommand({
    name: "schedules delete",
    summary: "Delete a schedule (not the default or last one)",
    usage: "schedules delete <id> --yes",
    example: "vibecal schedules delete 6f1c2b8e-4d0a-4f5e-9b7a-1c2d3e4f5a6b --yes",
    destructive: true,
    args: [ID],
    async run(ctx) {
      const client = ctx.client();
      const schedule = await resolveSchedule(client, ctx.args.id);
      await ctx.confirm(`Delete schedule "${schedule.name}"? Event types using it fall back to the default schedule.`);
      await client.delete(`/schedules/${schedule.id}`);
      ctx.print({ deleted: true, id: schedule.id }, `Deleted schedule ${schedule.name}.`);
    },
  }),
  defineCommand({
    name: "schedules set-hours",
    summary: "Change weekly hours of the given weekdays only (off = unavailable)",
    usage: "schedules set-hours <id|default> [--mon 09:00-12:00,13:00-17:00] [--tue off] … [--sun off]",
    example: "vibecal schedules set-hours default --fri 09:00-13:00 --sat off",
    args: [ID],
    flags: DAY_FLAGS,
    async run(ctx) {
      const changes = weekdayChanges(ctx.flags);
      if (!changes.size) throw new UsageError(`Pass at least one weekday: ${WEEKDAY_FLAGS.map((d) => `--${d}`).join(" ")}`);
      const schedule = await replace(ctx, ctx.args.id, (s) => scheduleBody(s, { rules: mergeWeeklyRules(s.rules, changes) }));
      ctx.print(schedule, scheduleText(ctx, schedule));
    },
  }),
  defineCommand({
    name: "schedules set-timezone",
    summary: "Change the time zone of a schedule",
    usage: "schedules set-timezone <id|default> <tz>",
    example: "vibecal schedules set-timezone default America/New_York",
    args: [ID, { name: "timezone", required: true, description: "IANA time zone" }],
    async run(ctx) {
      const timeZone = assertTimeZone(ctx.args.timezone);
      const schedule = await replace(ctx, ctx.args.id, (s) => scheduleBody(s, { timeZone }));
      ctx.print(schedule, `Schedule ${schedule.name} now uses ${schedule.timeZone}.`);
    },
  }),
  defineCommand({
    name: "schedules set-default",
    summary: "Make a schedule the default (used by event types without a schedule)",
    usage: "schedules set-default <id>",
    example: "vibecal schedules set-default 6f1c2b8e-4d0a-4f5e-9b7a-1c2d3e4f5a6b",
    args: [ID],
    async run(ctx) {
      const schedule = await replace(ctx, ctx.args.id, (s) => scheduleBody(s, { isDefault: true }));
      ctx.print(schedule, `Schedule ${schedule.name} is now the default.`);
    },
  }),
  defineCommand({
    name: "schedules override",
    summary: "Set a date override: unavailable all day or custom hours (replaces that date's override)",
    usage: "schedules override <id|default> --date YYYY-MM-DD[,…] (--unavailable | --hours 10:00-12:00[,…])",
    example: "vibecal schedules override default --date 2026-12-24,2026-12-31 --unavailable",
    args: [ID],
    flags: {
      date: DATE_FLAG,
      unavailable: { type: "boolean", description: "No availability on these dates" },
      hours: { type: "string", description: "Hours on these dates instead of the weekly hours, e.g. 10:00-12:00,14:00-16:00" },
    },
    async run(ctx) {
      const dates = parseDates(ctx.flags.date);
      const { unavailable, hours } = ctx.flags;
      if (Boolean(unavailable) === (hours !== undefined)) throw new UsageError("Pass exactly one of --unavailable or --hours.");
      const intervals = unavailable ? null : parseIntervals(hours, "hours");
      if (intervals && !intervals.length) throw new UsageError("--hours off: use --unavailable instead.");
      const schedule = await replace(ctx, ctx.args.id, (s) => scheduleBody(s, { overrides: setOverrides(s.overrides, dates, intervals) }));
      ctx.print(schedule, scheduleText(ctx, schedule));
    },
  }),
  defineCommand({
    name: "schedules clear-override",
    summary: "Remove date overrides so the weekly hours apply again",
    usage: "schedules clear-override <id|default> --date YYYY-MM-DD[,…]",
    example: "vibecal schedules clear-override default --date 2026-12-24",
    args: [ID],
    flags: { date: DATE_FLAG },
    async run(ctx) {
      const dates = parseDates(ctx.flags.date);
      const client = ctx.client();
      const current = await resolveSchedule(client, ctx.args.id);
      if (!current.overrides.some((o) => dates.includes(o.date))) {
        return ctx.print(current, `No override on ${dates.join(", ")}; nothing changed.`);
      }
      const schedule = await client.put(`/schedules/${current.id}`, scheduleBody(current, { overrides: clearOverrides(current.overrides, dates) }));
      ctx.print(schedule, scheduleText(ctx, schedule));
    },
  }),
];
