import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { TOKEN, cli, fakeInstance, sandbox } from "./helpers.mjs";

let box;
let instance;
let run;
beforeEach(async () => {
  box = sandbox();
  instance = await fakeInstance();
  run = (args, options = {}) => cli(box, args, { ...options, env: { VIBECAL_TOKEN: TOKEN, VIBECAL_INSTANCE: instance.url, ...options.env } });
});
afterEach(async () => {
  box.cleanup();
  await instance.close();
});

const writes = () => instance.requests.filter((r) => r.method !== "GET");
const last = (method) => instance.requests.filter((r) => r.method === method).at(-1);
const seedSlots = () => {
  instance.state.slots = { timeZone: "Europe/Berlin", slots: { "2026-12-01": ["2026-12-01T09:00:00.000Z", "2026-12-01T09:30:00.000Z"], "2026-12-02": [] } };
};
async function book(start = "2026-12-01T10:00") {
  if (!instance.state.slots) seedSlots();
  const res = await run(["bookings", "create", "--event", "30min", "--start", start, "--name", "Grace Hopper", "--email", "grace@example.com", "--json"]);
  assert.equal(res.code, 0, res.stdout + res.stderr);
  return res.json;
}

test("me update sends only the given fields; no fields is a usage error", async () => {
  const res = await run(["me", "update", "--timezone", "America/New_York", "--time-format", "12", "--week-start", "0", "--json"]);
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(last("PATCH").body, { timeZone: "America/New_York", timeFormat: 12, weekStart: 0 });
  assert.equal(res.json.timeZone, "America/New_York");
  const none = await run(["me", "update", "--json"]);
  assert.equal(none.code, 2);
  assert.equal(none.json.error, "usage_error");
  const badZone = await run(["me", "update", "--timezone", "Mars/Base"]);
  assert.equal(badZone.code, 2);
  assert.match(badZone.stderr, /Unknown time zone/);
  assert.equal(writes().length, 1);
});

test("API validation errors exit 1 with {error, message, details}", async () => {
  const res = await run(["me", "update", "--username", "api", "--json"]);
  assert.equal(res.code, 1);
  assert.deepEqual(res.json, { error: "bad_request", message: "Validation failed", details: { username: "reserved" } });
});

test("event types resolve by slug or id; create/update map flags to the API body", async () => {
  const created = await run(["event-types", "create", "--title", "Intro call", "--duration", "20", "--interval", "none", "--buffer-after", "5", "--hidden", "--json"]);
  assert.equal(created.code, 0, created.stderr);
  assert.deepEqual(last("POST").body, { title: "Intro call", durationMinutes: 20, slotIntervalMinutes: null, bufferAfterMinutes: 5, hidden: true });
  assert.equal(created.json.slug, "intro-call");

  const bySlug = await run(["event-types", "get", "intro-call", "--json"]);
  assert.equal(bySlug.json.id, created.json.id);
  const byId = await run(["event-types", "get", created.json.id, "--json"]);
  assert.equal(byId.json.slug, "intro-call");
  assert.equal(instance.requests.at(-1).url, `/api/v1/event-types/${created.json.id}`);

  const updated = await run(["event-types", "update", "intro-call", "--no-hidden", "--schedule", "default", "--window-days", "30", "--json"]);
  assert.equal(updated.code, 0, updated.stderr);
  assert.equal(last("PATCH").url, `/api/v1/event-types/${created.json.id}`);
  assert.deepEqual(last("PATCH").body, { bookingWindowDays: 30, scheduleId: null, hidden: false });

  const missing = await run(["event-types", "get", "nope", "--json"]);
  assert.equal(missing.code, 1);
  assert.equal(missing.json.error, "not_found");
  const both = await run(["event-types", "update", "intro-call", "--hidden", "--no-hidden"]);
  assert.equal(both.code, 2);
  const notInt = await run(["event-types", "create", "--title", "x", "--duration", "half"]);
  assert.equal(notInt.code, 2);
  assert.match(notInt.stderr, /--duration must be a whole number/);
  const nothing = await run(["event-types", "update", "intro-call"]);
  assert.equal(nothing.code, 2);
});

test("human list output is an aligned table", async () => {
  const res = await run(["event-types", "list"]);
  assert.equal(res.code, 0, res.stderr);
  const [header, row] = res.stdout.trim().split("\n");
  assert.match(header, /^SLUG\s+TITLE\s+DURATION\s+HIDDEN\s+URL$/);
  assert.equal(row.indexOf("30 Minute Meeting"), header.indexOf("TITLE"));
  assert.ok(row.endsWith(`${instance.url}/ada/30min`));
});

test("schedules set-hours GETs, changes only the given weekdays and PUTs the full schedule", async () => {
  const [schedule] = instance.state.schedules;
  schedule.overrides = [{ date: "2026-12-24", start: null, end: null }];
  const res = await run(["schedules", "set-hours", "default", "--mon", "09:00-12:00,13:00-17:00", "--fri", "off", "--sat", "10:00-14:00", "--json"]);
  assert.equal(res.code, 0, res.stderr);
  const put = last("PUT");
  assert.equal(put.url, `/api/v1/schedules/${schedule.id}`);
  assert.deepEqual(put.body, {
    name: "Working hours",
    timeZone: "Europe/Berlin",
    isDefault: true,
    rules: [
      { weekday: 1, start: "09:00", end: "12:00" },
      { weekday: 1, start: "13:00", end: "17:00" },
      { weekday: 2, start: "09:00", end: "17:00" },
      { weekday: 3, start: "09:00", end: "17:00" },
      { weekday: 4, start: "09:00", end: "17:00" },
      { weekday: 6, start: "10:00", end: "14:00" },
    ],
    overrides: [{ date: "2026-12-24", start: null, end: null }],
  });
  assert.equal(res.json.id, schedule.id);

  const human = await run(["schedules", "get", schedule.id]);
  assert.match(human.stdout, /Mon\s+09:00-12:00, 13:00-17:00\n/);
  assert.match(human.stdout, /Fri\s+off\n/);
  assert.match(human.stdout, /2026-12-24 Thu\s+unavailable/);

  const noDay = await run(["schedules", "set-hours", "default"]);
  assert.equal(noDay.code, 2);
  const badHours = await run(["schedules", "set-hours", "default", "--tue", "17:00-09:00"]);
  assert.equal(badHours.code, 2);
  assert.equal(writes().length, 1);
});

test("schedules override and clear-override touch only the given dates", async () => {
  const id = instance.state.schedules[0].id;
  await run(["schedules", "override", id, "--date", "2026-12-24,2026-12-31", "--unavailable"]);
  assert.deepEqual(last("PUT").body.overrides, [{ date: "2026-12-24", start: null, end: null }, { date: "2026-12-31", start: null, end: null }]);
  await run(["schedules", "override", id, "--date", "2026-12-31", "--hours", "10:00-12:00"]);
  assert.deepEqual(last("PUT").body.overrides, [{ date: "2026-12-24", start: null, end: null }, { date: "2026-12-31", start: "10:00", end: "12:00" }]);
  await run(["schedules", "clear-override", id, "--date", "2026-12-24"]);
  assert.deepEqual(last("PUT").body.overrides, [{ date: "2026-12-31", start: "10:00", end: "12:00" }]);
  assert.deepEqual(last("PUT").body.rules, instance.state.schedules[0].rules);

  const puts = instance.requests.filter((r) => r.method === "PUT").length;
  const noop = await run(["schedules", "clear-override", id, "--date", "2026-12-25"]);
  assert.equal(noop.code, 0);
  assert.match(noop.stdout, /nothing changed/);
  assert.equal(instance.requests.filter((r) => r.method === "PUT").length, puts);

  for (const args of [["--date", "2026-12-24"], ["--date", "2026-12-24", "--unavailable", "--hours", "10:00-11:00"], ["--date", "24.12.2026", "--unavailable"]]) {
    assert.equal((await run(["schedules", "override", id, ...args])).code, 2, args.join(" "));
  }
});

test("schedules create, set-timezone and set-default", async () => {
  const created = await run(["schedules", "create", "--name", "Mornings", "--mon", "08:00-12:00", "--json"]);
  assert.equal(created.code, 0, created.stderr);
  assert.deepEqual(last("POST").body, { name: "Mornings", timeZone: "Europe/Berlin", isDefault: false, rules: [{ weekday: 1, start: "08:00", end: "12:00" }], overrides: [] });
  const plain = await run(["schedules", "create", "--name", "Plain", "--timezone", "UTC", "--json"]);
  assert.equal(last("POST").body.rules.length, 5);
  assert.equal(plain.json.timeZone, "UTC");

  await run(["schedules", "set-timezone", created.json.id, "Asia/Tokyo"]);
  assert.equal(last("PUT").body.timeZone, "Asia/Tokyo");
  await run(["schedules", "set-default", created.json.id]);
  assert.equal(last("PUT").body.isDefault, true);
  assert.equal(instance.state.schedules.find((s) => s.isDefault).id, created.json.id);
});

test("slots: default range today … +7 days in the user zone, --json is the raw API result", async () => {
  seedSlots();
  const res = await run(["slots", "30min", "--json"]);
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(res.json, instance.state.slots);
  const query = new URL(last("GET").url, "http://x").searchParams;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date());
  assert.equal(query.get("from"), today);
  const to = new Date(`${today}T00:00:00Z`);
  to.setUTCDate(to.getUTCDate() + 7);
  assert.equal(query.get("to"), to.toISOString().slice(0, 10));
  assert.equal(query.get("timeZone"), "Europe/Berlin");
  assert.equal(query.get("eventTypeId"), instance.state.eventTypes[0].id);

  const human = await run(["slots", "30min", "--from", "2026-12-01", "--to", "2026-12-03"]);
  assert.match(human.stdout, /Tue 2026-12-01 {2}10:00 {2}10:30/);
  assert.doesNotMatch(human.stdout, /2026-12-02/);

  const reversed = await run(["slots", "30min", "--from", "2026-12-05", "--to", "2026-12-01"]);
  assert.equal(reversed.code, 2);
});

test("bookings create uses the public endpoint with the own username; local start uses the zone", async () => {
  const booking = await book("2026-12-01T10:00");
  const post = last("POST");
  assert.equal(post.url, "/api/v1/public/bookings");
  assert.deepEqual(post.body, { username: "ada", slug: "30min", start: "2026-12-01T09:00:00.000Z", name: "Grace Hopper", email: "grace@example.com", timeZone: "Europe/Berlin" });
  assert.equal(booking.attendee.email, "grace@example.com");

  const taken = await run(["bookings", "create", "--event", "30min", "--start", "2026-12-01T12:00:00Z", "--name", "x", "--email", "x@example.com", "--json"]);
  assert.equal(taken.code, 1);
  assert.equal(taken.json.error, "slot_unavailable");
  const missing = await run(["bookings", "create", "--event", "30min", "--start", "2026-12-01T10:00"]);
  assert.equal(missing.code, 2);
  assert.match(missing.stderr, /Missing --name/);
});

test("bookings reschedule passes rescheduleUid and the attendee from the booking", async () => {
  const booking = await book();
  const res = await run(["bookings", "reschedule", booking.uid, "--start", "2026-12-01T09:30:00Z", "--json"]);
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(last("POST").body, {
    username: "ada", slug: "30min", start: "2026-12-01T09:30:00.000Z", name: "Grace Hopper", email: "grace@example.com", timeZone: "Europe/Berlin", rescheduleUid: booking.uid,
  });
  assert.equal(res.json.startTime, "2026-12-01T09:30:00.000Z");
});

test("bookings get: id → host endpoint, uid → public endpoint", async () => {
  const booking = await book();
  const byUid = await run(["bookings", "get", booking.uid, "--json"]);
  assert.equal(instance.requests.at(-1).url, `/api/v1/public/bookings/${booking.uid}`);
  assert.equal(byUid.json.canChange, true);
  const { id } = instance.state.bookings[0];
  const byId = await run(["bookings", "get", id, "--json"]);
  assert.equal(instance.requests.at(-1).url, `/api/v1/bookings/${id}`);
  assert.equal(byId.json.uid, booking.uid);
  const human = await run(["bookings", "get", id]);
  assert.match(human.stdout, /when: +2026-12-01 Tue 10:00-10:30 \(Europe\/Berlin\)/);
});

test("bookings list: pages, --all follows cursors, --from/--to filter by local day", async () => {
  seedSlots();
  instance.state.slots.slots["2026-12-03"] = ["2026-12-03T22:30:00.000Z"];
  await book("2026-12-01T10:00");
  await book("2026-12-01T10:30");
  await run(["bookings", "create", "--event", "30min", "--start", "2026-12-03T22:30:00Z", "--name", "Late", "--email", "late@example.com"]);

  const page = await run(["bookings", "list", "--limit", "2", "--json"]);
  assert.equal(page.code, 0, page.stdout + page.stderr);
  assert.equal(page.json.items.length, 2);
  assert.equal(page.json.nextCursor, "2");
  const all = await run(["bookings", "list", "--limit", "2", "--all", "--json"]);
  assert.equal(all.json.items.length, 3);
  assert.equal(all.json.nextCursor, null);
  const dec3 = await run(["bookings", "list", "--from", "2026-12-03", "--to", "2026-12-03", "--json"]);
  assert.deepEqual(dec3.json.items.map((b) => b.attendee.name), ["Late"]);

  const human = await run(["bookings", "list"]);
  assert.match(human.stdout, /^Times in Europe\/Berlin\nWHEN\s+TITLE\s+ATTENDEE\s+STATUS\s+UID\n2026-12-01 Tue 10:00-10:30/);
  assert.match(human.stdout, /2026-12-03 Thu 23:30-2026-12-04 00:00/);
  const bad = await run(["bookings", "list", "--status", "soon"]);
  assert.equal(bad.code, 2);
});

test("destructive commands need --yes without a TTY and send nothing", async () => {
  const booking = await book();
  const before = writes().length;
  const cases = [
    ["event-types", "delete", "30min"],
    ["schedules", "delete", instance.state.schedules[0].id],
    ["bookings", "cancel", booking.uid],
    ["google", "disconnect"],
    ["tokens", "revoke", instance.state.tokens[0].id],
  ];
  for (const args of cases) {
    const res = await run([...args, "--json"]);
    assert.equal(res.code, 2, args.join(" "));
    assert.equal(res.json.error, "usage_error");
    assert.match(res.json.message, /--yes/);
  }
  assert.equal(writes().length, before);
});

test("bookings cancel by uid resolves the id and cancels as host", async () => {
  const booking = await book();
  const res = await run(["bookings", "cancel", booking.uid, "--reason", "Sick", "--yes", "--json"]);
  assert.equal(res.code, 0, res.stderr);
  const { id } = instance.state.bookings[0];
  assert.equal(last("POST").url, `/api/v1/bookings/${id}/cancel`);
  assert.deepEqual(last("POST").body, { reason: "Sick" });
  assert.equal(res.json.cancelledBy, "host");
  const again = await run(["bookings", "cancel", id, "--yes", "--json"]);
  assert.equal(again.code, 1);
  assert.equal(again.json.error, "conflict");
  const againByUid = await run(["bookings", "cancel", booking.uid, "--yes", "--json"]);
  assert.equal(againByUid.code, 1);
  assert.deepEqual(againByUid.json, { error: "conflict", message: `Booking ${booking.uid} is already cancelled and cannot be changed.` });
  const unknown = await run(["bookings", "cancel", "doesnotexist", "--yes", "--json"]);
  assert.equal(unknown.json.error, "not_found");
});

test("delete with --yes: event type, schedule, token", async () => {
  const del = await run(["event-types", "delete", "30min", "--yes", "--json"]);
  assert.deepEqual(del.json, { deleted: true, id: last("DELETE").url.split("/").at(-1) });
  assert.equal(instance.state.eventTypes.length, 0);
  const defaultSchedule = await run(["schedules", "delete", "default", "--yes", "--json"]);
  assert.equal(defaultSchedule.code, 1);
  assert.equal(defaultSchedule.json.error, "conflict");
  const revoke = await run(["tokens", "revoke", instance.state.tokens[0].id, "--yes"]);
  assert.equal(revoke.code, 0, revoke.stderr);
  assert.match(revoke.stdout, /Revoked token cli/);
});

test("google: status, connect URL, set body, disconnect", async () => {
  Object.assign(instance.state.google, {
    connected: true, status: "active", email: "ada@gmail.com", targetCalendarId: "primary",
    calendars: [
      { id: "primary", summary: "Ada", primary: true, accessRole: "owner", checkConflicts: true },
      { id: "team@group.calendar.google.com", summary: "Team", primary: false, accessRole: "reader", checkConflicts: false },
    ],
  });
  const status = await run(["google", "status"]);
  assert.match(status.stdout, /account: +ada@gmail.com/);
  const connect = await run(["google", "connect", "--json"]);
  assert.match(connect.json.url, /\/api\/v1\/google\/callback/);
  const set = await run(["google", "set", "--conflicts", "primary,team@group.calendar.google.com", "--json"]);
  assert.deepEqual(last("PATCH").body, { conflictCalendarIds: ["primary", "team@group.calendar.google.com"] });
  assert.equal(set.json.calendars[1].checkConflicts, true);
  await run(["google", "set", "--conflicts", "none"]);
  assert.deepEqual(last("PATCH").body, { conflictCalendarIds: [] });
  const calendars = await run(["google", "calendars"]);
  assert.match(calendars.stdout, /^TARGET\s+CONFLICTS\s+CALENDAR\s+ACCESS\s+ID\n\*/);
  assert.equal((await run(["google", "set"])).code, 2);
  const off = await run(["google", "disconnect", "--yes", "--json"]);
  assert.deepEqual(off.json, { disconnected: true });
  assert.equal(last("DELETE").url, "/api/v1/google");
});

test("tokens create prints the new token once; other output stays redacted", async () => {
  const human = await run(["tokens", "create", "--name", "agent"]);
  assert.equal(human.code, 0, human.stderr);
  const token = `vcal_${"1234567".padEnd(48, "f")}`;
  assert.equal(human.stdout.split(token).length - 1, 1);
  const json = await run(["tokens", "create", "--name", "agent2", "--json"]);
  assert.equal(json.json.token, token);
  const list = await run(["tokens", "list", "--json"]);
  assert.ok(!list.stdout.includes(TOKEN));
});
