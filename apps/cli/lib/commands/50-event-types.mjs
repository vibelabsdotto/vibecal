import { UsageError } from "../errors.mjs";
import { defineCommand } from "../registry.mjs";
import { resolveEventType } from "../resolve.mjs";

const REF = { name: "ref", required: true, description: "Event type id or slug" };

const FIELD_FLAGS = {
  title: { type: "string", description: "Title (max 120)" },
  slug: { type: "string", description: "URL slug, a-z 0-9 and -, max 60 (create: from the title)" },
  description: { type: "string", description: "Plain-text description (max 2000)" },
  duration: { type: "integer", description: "Duration in minutes (5-480)" },
  interval: { type: "string", description: "Slot step in minutes (5-480), or 'none' = duration" },
  "buffer-before": { type: "integer", description: "Free minutes before a meeting (0-240)", default: 0 },
  "buffer-after": { type: "integer", description: "Free minutes after a meeting (0-240)", default: 0 },
  "min-notice": { type: "integer", description: "Minimum notice in minutes (0-43200)", default: 120 },
  "window-days": { type: "integer", description: "How many days ahead people can book (1-365)", default: 60 },
  schedule: { type: "string", description: "Schedule id, or 'default' = your default schedule" },
  hidden: { type: "boolean", description: "Hide from the public profile (direct link still works)" },
  "no-hidden": { type: "boolean", description: "Show on the public profile" },
};
const FIELD_USAGE = "[--slug <s>] [--description <d>] [--interval <min|none>] [--buffer-before <min>] [--buffer-after <min>] [--min-notice <min>] [--window-days <d>] [--schedule <id|default>] [--hidden|--no-hidden]";

/** API body from the given flags only. */
export function eventTypeBody(flags) {
  const body = {};
  const set = (flag, key, value = flags[flag]) => {
    if (flags[flag] !== undefined) body[key] = value;
  };
  set("title", "title");
  set("slug", "slug");
  set("description", "description");
  set("duration", "durationMinutes");
  if (flags.interval !== undefined) {
    if (flags.interval === "none") body.slotIntervalMinutes = null;
    else if (/^\d{1,4}$/.test(flags.interval)) body.slotIntervalMinutes = Number(flags.interval);
    else throw new UsageError(`--interval must be minutes or "none" (got "${flags.interval}").`);
  }
  set("buffer-before", "bufferBeforeMinutes");
  set("buffer-after", "bufferAfterMinutes");
  set("min-notice", "minimumNoticeMinutes");
  set("window-days", "bookingWindowDays");
  if (flags.schedule !== undefined) body.scheduleId = flags.schedule === "default" ? null : flags.schedule;
  if (flags.hidden && flags["no-hidden"]) throw new UsageError("--hidden and --no-hidden are mutually exclusive.");
  if (flags.hidden) body.hidden = true;
  if (flags["no-hidden"]) body.hidden = false;
  return body;
}

function eventTypeText(ctx, e) {
  return ctx.keyValues([
    ["title", e.title],
    ["slug", e.slug],
    ["url", e.bookingUrl],
    ["duration", `${e.durationMinutes} min`],
    ["interval", e.slotIntervalMinutes === null ? "= duration" : `${e.slotIntervalMinutes} min`],
    ["buffers", `${e.bufferBeforeMinutes} min before, ${e.bufferAfterMinutes} min after`],
    ["minNotice", `${e.minimumNoticeMinutes} min`],
    ["window", `${e.bookingWindowDays} days`],
    ["schedule", e.scheduleId ?? "default"],
    ["hidden", e.hidden ? "yes" : "no"],
    ["description", e.description || "-"],
    ["id", e.id],
  ]);
}

export default [
  defineCommand({
    name: "event-types list",
    summary: "List event types with their booking URLs",
    example: "vibecal event-types list",
    async run(ctx) {
      const data = await ctx.client().get("/event-types");
      ctx.print(data, ctx.table(data.items, [
        { key: "slug", label: "SLUG" },
        { key: "title", label: "TITLE" },
        { key: "durationMinutes", label: "DURATION", format: (v) => `${v} min` },
        { key: "hidden", label: "HIDDEN", format: (v) => (v ? "yes" : "-") },
        { key: "bookingUrl", label: "URL" },
      ]));
    },
  }),
  defineCommand({
    name: "event-types get",
    summary: "Show one event type",
    usage: "event-types get <id|slug>",
    example: "vibecal event-types get 30min",
    args: [REF],
    async run(ctx) {
      const eventType = await resolveEventType(ctx.client(), ctx.args.ref);
      ctx.print(eventType, eventTypeText(ctx, eventType));
    },
  }),
  defineCommand({
    name: "event-types create",
    summary: "Create an event type (slug from the title unless given)",
    usage: `event-types create --title <t> --duration <min> ${FIELD_USAGE}`,
    example: 'vibecal event-types create --title "Intro call" --duration 20 --slug intro',
    flags: { ...FIELD_FLAGS, title: { ...FIELD_FLAGS.title, required: true }, duration: { ...FIELD_FLAGS.duration, required: true } },
    async run(ctx) {
      const eventType = await ctx.client().post("/event-types", eventTypeBody(ctx.flags));
      ctx.print(eventType, `Created ${eventType.title} (${eventType.durationMinutes} min): ${eventType.bookingUrl}`);
    },
  }),
  defineCommand({
    name: "event-types update",
    summary: "Change an event type (only the given fields change)",
    usage: `event-types update <id|slug> [--title <t>] [--duration <min>] ${FIELD_USAGE}`,
    example: "vibecal event-types update 30min --duration 45 --buffer-after 10",
    args: [REF],
    flags: FIELD_FLAGS,
    async run(ctx) {
      const body = eventTypeBody(ctx.flags);
      if (!Object.keys(body).length) throw new UsageError("Nothing to change. See: vibecal event-types update --help");
      const client = ctx.client();
      const current = await resolveEventType(client, ctx.args.ref);
      const eventType = await client.patch(`/event-types/${current.id}`, body);
      ctx.print(eventType, eventTypeText(ctx, eventType));
    },
  }),
  defineCommand({
    name: "event-types delete",
    summary: "Delete an event type (existing bookings stay)",
    usage: "event-types delete <id|slug> --yes",
    example: "vibecal event-types delete intro --yes",
    destructive: true,
    args: [REF],
    async run(ctx) {
      const client = ctx.client();
      const eventType = await resolveEventType(client, ctx.args.ref);
      await ctx.confirm(`Delete event type "${eventType.title}" (${eventType.bookingUrl})?`);
      await client.delete(`/event-types/${eventType.id}`);
      ctx.print({ deleted: true, id: eventType.id }, `Deleted event type ${eventType.slug}.`);
    },
  }),
];
