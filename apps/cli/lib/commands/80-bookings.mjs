import { CliError } from "../errors.mjs";
import { defineCommand } from "../registry.mjs";
import { eachBooking, isId, resolveBookingId, resolveBookingUid } from "../resolve.mjs";
import { assertTimeZone, formatRange, localDate, parseDay, parseInstant } from "../time.mjs";

const REF = { name: "ref", required: true, description: "Booking id or uid" };
const TIMEZONE_FLAG = { type: "string", description: "Time zone for displayed times (default: your profile time zone)" };

function attendeeText(attendee) {
  return attendee ? `${attendee.name} <${attendee.email}>` : "";
}

function bookingRows(items, timeZone, timeFormat) {
  return items.map((b) => ({
    when: formatRange(b.startTime, b.endTime, timeZone, timeFormat),
    title: b.eventType?.title ?? b.title,
    attendee: attendeeText(b.attendee),
    status: b.status,
    uid: b.uid,
  }));
}

/** Detail view for a `Booking` (host) or `PublicBooking` (by uid). */
function bookingText(ctx, b, timeZone, timeFormat, manageUrl) {
  const pairs = [
    ["title", b.title],
    ["when", `${formatRange(b.startTime, b.endTime, timeZone, timeFormat)} (${timeZone})`],
    ["status", b.status],
    ["attendee", `${attendeeText(b.attendee)} (${b.attendee.timeZone})`],
    ["eventType", b.eventType ? `${b.eventType.title} (${b.eventType.slug})` : "-"],
    ["meet", b.meetUrl ?? "-"],
    ["manage", b.manageUrl ?? manageUrl],
  ];
  if (b.host) pairs.push(["host", `${b.host.name} (@${b.host.username})`], ["canChange", b.canChange ? "yes" : "no"]);
  if (b.notes) pairs.push(["notes", b.notes]);
  if (b.rescheduleCount) pairs.push(["rescheduled", `${b.rescheduleCount}x`]);
  if (b.status === "cancelled") pairs.push(["cancelledBy", b.cancelledBy ?? "-"], ["reason", b.cancellationReason || "-"]);
  pairs.push(["uid", b.uid]);
  if (b.id) pairs.push(["id", b.id]);
  return ctx.keyValues(pairs);
}

async function displayZone(ctx) {
  const me = await ctx.me();
  return { timeZone: assertTimeZone(ctx.flags.timezone ?? me.timeZone), timeFormat: me.timeFormat };
}

export default [
  defineCommand({
    name: "bookings list",
    summary: "List bookings (upcoming ascending, past/cancelled descending); --from/--to filter by day",
    usage: "bookings list [--status upcoming|past|cancelled] [--limit <n>] [--cursor <c>] [--all] [--from <day>] [--to <day>] [--timezone <tz>]",
    example: "vibecal bookings list --from today --to +6",
    flags: {
      status: { type: "string", choices: ["upcoming", "past", "cancelled"], default: "upcoming", description: "Which bookings" },
      limit: { type: "integer", default: 50, description: "Page size (1-100)" },
      cursor: { type: "string", description: "nextCursor of a previous page" },
      all: { type: "boolean", description: "Follow nextCursor and return every page" },
      from: { type: "string", description: "Only bookings starting on/after this day (YYYY-MM-DD, today, tomorrow, +N); implies --all" },
      to: { type: "string", description: "Only bookings starting on/before this day; implies --all" },
      timezone: TIMEZONE_FLAG,
    },
    async run(ctx) {
      const client = ctx.client();
      const { status = "upcoming", limit, cursor, all, from, to } = ctx.flags;
      const filtered = from !== undefined || to !== undefined;
      const needZone = filtered || !ctx.json;
      const zone = needZone ? await displayZone(ctx) : null;
      let data;
      if (!all && !filtered) {
        data = await client.get("/bookings", { status, limit, cursor });
      } else {
        const fromDay = from === undefined ? null : parseDay(from, zone.timeZone, "from");
        const toDay = to === undefined ? null : parseDay(to, zone.timeZone, "to");
        const items = [];
        await eachBooking(client, { status, limit }, (item) => {
          if (!filtered) return void items.push(item);
          const day = localDate(item.startTime, zone.timeZone);
          if (status === "upcoming" && toDay && day > toDay) return true;
          if (status === "past" && fromDay && day < fromDay) return true;
          if ((!fromDay || day >= fromDay) && (!toDay || day <= toDay)) items.push(item);
          return false;
        });
        data = { items, nextCursor: null };
      }
      if (ctx.json) return ctx.print(data);
      const lines = [`Times in ${zone.timeZone}`, ctx.table(bookingRows(data.items, zone.timeZone, zone.timeFormat), [
        { key: "when", label: "WHEN" },
        { key: "title", label: "TITLE" },
        { key: "attendee", label: "ATTENDEE" },
        { key: "status", label: "STATUS" },
        { key: "uid", label: "UID" },
      ])];
      if (data.nextCursor) lines.push("", `More: vibecal bookings list --status ${status} --cursor ${data.nextCursor}  (or --all)`);
      ctx.print(data, lines);
    },
  }),
  defineCommand({
    name: "bookings get",
    summary: "Show a booking (id: host view; uid: public booking view)",
    usage: "bookings get <id|uid> [--timezone <tz>]",
    example: "vibecal bookings get Xk3v9QmT0bq2LrW8yZ1aB4cD5eF6gH7i",
    args: [REF],
    flags: { timezone: TIMEZONE_FLAG },
    async run(ctx) {
      const client = ctx.client();
      const ref = ctx.args.ref;
      const booking = isId(ref) ? await client.get(`/bookings/${ref}`) : await client.get(`/public/bookings/${encodeURIComponent(ref)}`);
      if (ctx.json) return ctx.print(booking);
      const zone = await displayZone(ctx);
      ctx.print(booking, bookingText(ctx, booking, zone.timeZone, zone.timeFormat, `${client.url}/booking/${booking.uid}`));
    },
  }),
  defineCommand({
    name: "bookings cancel",
    summary: "Cancel a booking as the host (Google notifies the attendee)",
    usage: "bookings cancel <id|uid> [--reason <text>] --yes",
    example: 'vibecal bookings cancel Xk3v9QmT0bq2LrW8yZ1aB4cD5eF6gH7i --reason "Sick, sorry" --yes',
    destructive: true,
    args: [REF],
    flags: { reason: { type: "string", description: "Shown to the attendee" }, timezone: TIMEZONE_FLAG },
    async run(ctx) {
      const client = ctx.client();
      const id = await resolveBookingId(client, ctx.args.ref);
      if (!ctx.flags.yes) {
        const current = await client.get(`/bookings/${id}`);
        const zone = await displayZone(ctx);
        await ctx.confirm(`Cancel "${current.title}" on ${formatRange(current.startTime, current.endTime, zone.timeZone, zone.timeFormat)} with ${attendeeText(current.attendee)}?`);
      }
      const booking = await client.post(`/bookings/${id}/cancel`, ctx.flags.reason === undefined ? {} : { reason: ctx.flags.reason });
      ctx.print(booking, `Cancelled ${booking.title} (${booking.uid}).`);
    },
  }),
  defineCommand({
    name: "bookings create",
    summary: "Book one of your event types for someone (public booking flow with your username)",
    usage: "bookings create --event <slug> --start <ISO> --name <n> --email <e> [--notes <t>] [--timezone <tz>] [--locale de|en]",
    example: 'vibecal bookings create --event 30min --start 2026-12-01T10:00 --name "Grace Hopper" --email grace@example.com --timezone Europe/Berlin',
    flags: {
      event: { type: "string", required: true, description: "Event type slug (or id)" },
      start: { type: "string", required: true, description: "A free slot: ISO-8601 with offset, or local YYYY-MM-DDTHH:MM in --timezone" },
      name: { type: "string", required: true, description: "Attendee name" },
      email: { type: "string", required: true, description: "Attendee email (Google sends the invitation)" },
      notes: { type: "string", description: "Notes for the meeting" },
      timezone: { type: "string", description: "Attendee time zone (default: your profile time zone)" },
      locale: { type: "string", choices: ["de", "en"], description: "Attendee language" },
    },
    async run(ctx) {
      const client = ctx.client();
      const me = await ctx.me();
      const timeZone = assertTimeZone(ctx.flags.timezone ?? me.timeZone);
      const start = parseInstant(ctx.flags.start, timeZone);
      const slug = isId(ctx.flags.event) ? (await client.get(`/event-types/${ctx.flags.event}`)).slug : ctx.flags.event;
      const body = { username: me.username, slug, start, name: ctx.flags.name, email: ctx.flags.email, timeZone };
      if (ctx.flags.notes !== undefined) body.notes = ctx.flags.notes;
      if (ctx.flags.locale !== undefined) body.locale = ctx.flags.locale;
      const booking = await client.post("/public/bookings", body);
      ctx.print(booking, [
        `Booked ${booking.title}: ${formatRange(booking.startTime, booking.endTime, me.timeZone, me.timeFormat)} (${me.timeZone})`,
        `Attendee: ${attendeeText(booking.attendee)}`,
        `Meet:     ${booking.meetUrl ?? "-"}`,
        `Manage:   ${client.url}/booking/${booking.uid}`,
        `UID:      ${booking.uid}`,
      ]);
    },
  }),
  defineCommand({
    name: "bookings reschedule",
    summary: "Move a booking to another free slot (same Google event and Meet link)",
    usage: "bookings reschedule <uid|id> --start <ISO> [--timezone <tz>]",
    example: "vibecal bookings reschedule Xk3v9QmT0bq2LrW8yZ1aB4cD5eF6gH7i --start 2026-12-02T14:00",
    args: [REF],
    flags: {
      start: { type: "string", required: true, description: "New start: ISO-8601 with offset, or local YYYY-MM-DDTHH:MM in --timezone" },
      timezone: { type: "string", description: "Time zone for a local --start and for display (default: the host time zone)" },
    },
    async run(ctx) {
      const client = ctx.client();
      const uid = await resolveBookingUid(client, ctx.args.ref);
      const current = await client.get(`/public/bookings/${encodeURIComponent(uid)}`);
      if (!current.eventType) throw new CliError("This booking's event type was deleted, so it cannot be rescheduled. Cancel it and book again.", "conflict");
      const timeZone = assertTimeZone(ctx.flags.timezone ?? current.host.timeZone);
      const start = parseInstant(ctx.flags.start, timeZone);
      const booking = await client.post("/public/bookings", {
        username: current.host.username,
        slug: current.eventType.slug,
        start,
        name: current.attendee.name,
        email: current.attendee.email,
        timeZone: current.attendee.timeZone,
        rescheduleUid: uid,
      });
      ctx.print(booking, [
        `Rescheduled ${booking.title}: ${formatRange(booking.startTime, booking.endTime, timeZone)} (${timeZone})`,
        `Was:  ${formatRange(current.startTime, current.endTime, timeZone)}`,
        `Meet: ${booking.meetUrl ?? "-"}`,
      ]);
    },
  }),
];
