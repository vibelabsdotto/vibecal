import { UsageError } from "../errors.mjs";
import { defineCommand } from "../registry.mjs";
import { resolveEventType } from "../resolve.mjs";
import { addDays, assertTimeZone, localTime, parseDay, weekdayOf } from "../time.mjs";

const PER_LINE = 8;

/** Human slot list grouped by day, times in `timeZone`. */
export function slotsText(result, { title, from, to, timeFormat }) {
  const days = Object.keys(result.slots).filter((day) => result.slots[day].length).sort();
  const header = `${title}: free slots ${from} … ${to} (${result.timeZone})`;
  if (!days.length) return [header, "", "No free slots in this range."];
  const lines = [header, ""];
  for (const day of days) {
    const times = result.slots[day].map((slot) => localTime(slot, result.timeZone, timeFormat).padStart(timeFormat === 12 ? 8 : 5));
    for (let i = 0; i < times.length; i += PER_LINE) {
      lines.push(`${i === 0 ? `${weekdayOf(day)} ${day}` : "".padEnd(14)}  ${times.slice(i, i + PER_LINE).join("  ")}`);
    }
  }
  return lines;
}

export default [
  defineCommand({
    name: "slots",
    summary: "Free booking slots of an event type (default today … +7 days in your time zone)",
    usage: "slots <id|slug> [--from YYYY-MM-DD|today|+N] [--to YYYY-MM-DD|+N] [--timezone <tz>]",
    example: "vibecal slots 30min --from tomorrow --to +14",
    args: [{ name: "ref", required: true, description: "Event type id or slug" }],
    flags: {
      from: { type: "string", default: "today", description: "First day (YYYY-MM-DD, today, tomorrow or +N days)" },
      to: { type: "string", default: "from + 7 days", description: "Last day, inclusive (max 42 days per request)" },
      timezone: { type: "string", description: "Display time zone (default: your profile time zone)" },
    },
    async run(ctx) {
      const client = ctx.client();
      const me = await ctx.me();
      const timeZone = assertTimeZone(ctx.flags.timezone ?? me.timeZone);
      const from = parseDay(ctx.flags.from ?? "today", timeZone, "from");
      const to = ctx.flags.to === undefined ? addDays(from, 7) : parseDay(ctx.flags.to, timeZone, "to");
      if (to < from) throw new UsageError(`--to ${to} is before --from ${from}.`);
      const eventType = await resolveEventType(client, ctx.args.ref);
      const result = await client.get("/slots", { eventTypeId: eventType.id, from, to, timeZone });
      ctx.print(result, slotsText(result, { title: `${eventType.title} (${eventType.durationMinutes} min)`, from, to, timeFormat: me.timeFormat }));
    },
  }),
];
