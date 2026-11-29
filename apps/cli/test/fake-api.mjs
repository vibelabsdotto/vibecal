import { randomUUID } from "node:crypto";

/**
 * In-memory VibeCal API following docs/CONTRACT.md §7, just deep enough for
 * CLI tests. `state` is exposed so tests can seed and inspect it.
 */
export function createFakeApi({ token, me, origin }) {
  const now = "2026-11-29T10:00:00.000Z";
  const state = {
    me: { ...me },
    eventTypes: [],
    schedules: [],
    bookings: [],
    tokens: [{ id: randomUUID(), name: "cli", prefix: token.slice(0, 12), createdAt: now, lastUsedAt: now }],
    google: { connected: false, status: null, email: null, targetCalendarId: null, calendars: [] },
    slots: null,
    users: [
      { id: me.id, name: me.name, email: me.email, username: me.username, role: "admin", createdAt: now, hasPassword: true, googleSignInLinked: false, calendarConnected: false, upcomingBookings: 0 },
    ],
    settings: { signupOpen: true },
  };
  const scheduleId = randomUUID();
  state.schedules.push({
    id: scheduleId,
    name: "Working hours",
    timeZone: me.timeZone,
    isDefault: true,
    rules: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start: "09:00", end: "17:00" })),
    overrides: [],
    createdAt: now,
    updatedAt: now,
  });
  const eventType = (fields) => ({
    id: randomUUID(),
    slug: fields.slug ?? String(fields.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
    title: fields.title,
    description: "",
    durationMinutes: fields.durationMinutes,
    slotIntervalMinutes: null,
    bufferBeforeMinutes: 0,
    bufferAfterMinutes: 0,
    minimumNoticeMinutes: 120,
    bookingWindowDays: 60,
    scheduleId: null,
    hidden: false,
    position: 0,
    ...fields,
    get bookingUrl() {
      return `${origin()}/${state.me.username}/${this.slug}`;
    },
    createdAt: now,
    updatedAt: now,
  });
  state.eventTypes.push(eventType({ slug: "30min", title: "30 Minute Meeting", durationMinutes: 30 }));
  const uid = () => randomUUID().replace(/-/g, "");
  const publicBooking = (b) => ({
    uid: b.uid,
    title: b.title,
    startTime: b.startTime,
    endTime: b.endTime,
    status: b.status,
    meetUrl: b.meetUrl,
    host: { name: state.me.name, username: state.me.username, timeZone: state.me.timeZone },
    attendee: { name: b.attendee.name, email: b.attendee.email, timeZone: b.attendee.timeZone },
    eventType: b.eventType ? { slug: b.eventType.slug, title: b.eventType.title, durationMinutes: 30 } : null,
    cancellationReason: b.cancellationReason,
    canChange: b.status === "accepted",
  });
  const json = (status, body) => ({ status, body });
  const notFound = () => json(404, { error: "not_found", message: "Not found" });
  const json2 = (o) => JSON.parse(JSON.stringify(o));

  function handle(method, url, body, authorization) {
    const { pathname, searchParams } = new URL(url, "http://x");
    const path = pathname.replace(/^\/api\/v1/, "");
    const q = Object.fromEntries(searchParams);
    if (pathname === "/api/health") return json(200, { ok: true, db: true });

    if (path.startsWith("/public/")) {
      if (method === "POST" && path === "/public/bookings") {
        if (body.username !== state.me.username) return notFound();
        const type = state.eventTypes.find((e) => e.slug === body.slug);
        if (!type) return notFound();
        const allowed = Object.values(state.slots?.slots ?? {}).flat();
        if (!allowed.includes(body.start)) return json(409, { error: "slot_unavailable", message: "That time is no longer available." });
        const end = new Date(Date.parse(body.start) + type.durationMinutes * 60_000).toISOString();
        if (body.rescheduleUid) {
          const existing = state.bookings.find((b) => b.uid === body.rescheduleUid);
          if (!existing || existing.status !== "accepted") return json(409, { error: "conflict", message: "Cannot reschedule." });
          Object.assign(existing, { startTime: body.start, endTime: end, rescheduleCount: existing.rescheduleCount + 1 });
          return json(201, publicBooking(existing));
        }
        const booking = {
          id: randomUUID(),
          uid: uid(),
          title: `${type.title} – ${body.name}`,
          startTime: body.start,
          endTime: end,
          status: "accepted",
          attendee: { name: body.name, email: body.email, timeZone: body.timeZone, locale: body.locale ?? "de" },
          notes: body.notes ?? "",
          eventType: { id: type.id, slug: type.slug, title: type.title },
          meetUrl: "https://meet.google.com/fake-abcd-efg",
          googleEventId: "evt1",
          cancellationReason: "",
          cancelledBy: null,
          rescheduleCount: 0,
          get manageUrl() {
            return `${origin()}/booking/${this.uid}`;
          },
          createdAt: now,
          updatedAt: now,
        };
        state.bookings.push(booking);
        return json(201, publicBooking(booking));
      }
      const m = /^\/public\/bookings\/([^/]+)$/.exec(path);
      if (method === "GET" && m) {
        const booking = state.bookings.find((b) => b.uid === m[1]);
        return booking ? json(200, publicBooking(booking)) : notFound();
      }
      return notFound();
    }

    if (authorization !== `Bearer ${token}`) return json(401, { error: "unauthorized", message: "Authentication required" });

    if (path === "/me" && method === "GET") return json(200, { ...state.me, googleConnected: state.google.connected });
    if (path === "/me" && method === "PATCH") {
      if (body.username === "api") return json(400, { error: "bad_request", message: "Validation failed", details: { username: "reserved" } });
      Object.assign(state.me, body);
      return json(200, { ...state.me, googleConnected: state.google.connected });
    }

    if (path === "/event-types" && method === "GET") return json(200, { items: state.eventTypes });
    if (path === "/event-types" && method === "POST") {
      const created = eventType(body);
      state.eventTypes.push(created);
      return json(201, created);
    }
    let m = /^\/event-types\/([^/]+)$/.exec(path);
    if (m) {
      const index = state.eventTypes.findIndex((e) => e.id === m[1]);
      if (index === -1) return notFound();
      if (method === "GET") return json(200, state.eventTypes[index]);
      if (method === "PATCH") {
        Object.assign(state.eventTypes[index], body);
        return json(200, state.eventTypes[index]);
      }
      if (method === "DELETE") {
        state.eventTypes.splice(index, 1);
        return json(204, null);
      }
    }

    if (path === "/schedules" && method === "GET") return json(200, { items: state.schedules });
    if (path === "/schedules" && method === "POST") {
      const created = { id: randomUUID(), rules: [], overrides: [], isDefault: false, ...body, createdAt: now, updatedAt: now };
      state.schedules.push(created);
      return json(201, created);
    }
    m = /^\/schedules\/([^/]+)$/.exec(path);
    if (m) {
      const schedule = state.schedules.find((s) => s.id === m[1]);
      if (!schedule) return notFound();
      if (method === "GET") return json(200, schedule);
      if (method === "PUT") {
        for (const key of ["name", "timeZone", "isDefault", "rules", "overrides"]) {
          if (body[key] === undefined) return json(400, { error: "bad_request", message: `${key} is required`, details: { [key]: "required" } });
        }
        if (body.isDefault) for (const s of state.schedules) s.isDefault = false;
        Object.assign(schedule, json2(body));
        return json(200, schedule);
      }
      if (method === "DELETE") {
        if (schedule.isDefault) return json(409, { error: "conflict", message: "Cannot delete the default schedule." });
        state.schedules.splice(state.schedules.indexOf(schedule), 1);
        return json(204, null);
      }
    }

    if (path === "/bookings" && method === "GET") {
      const status = q.status ?? "upcoming";
      const limit = Number(q.limit ?? 50);
      const selected = state.bookings
        .filter((b) => (status === "cancelled" ? b.status === "cancelled" : b.status === "accepted" && (status === "upcoming" ? b.startTime >= now : b.startTime < now)))
        .sort((a, b) => (status === "upcoming" ? a.startTime.localeCompare(b.startTime) : b.startTime.localeCompare(a.startTime)));
      const offset = Number(q.cursor ?? 0);
      const items = selected.slice(offset, offset + limit);
      return json(200, { items, nextCursor: offset + limit < selected.length ? String(offset + limit) : null });
    }
    m = /^\/bookings\/([^/]+)(\/cancel)?$/.exec(path);
    if (m) {
      const booking = state.bookings.find((b) => b.id === m[1]);
      if (!booking) return notFound();
      if (method === "GET" && !m[2]) return json(200, booking);
      if (method === "POST" && m[2]) {
        if (booking.status !== "accepted") return json(409, { error: "conflict", message: "Already cancelled." });
        Object.assign(booking, { status: "cancelled", cancelledBy: "host", cancellationReason: body?.reason ?? "" });
        return json(200, booking);
      }
    }

    if (path === "/slots" && method === "GET") {
      if (!state.eventTypes.some((e) => e.id === q.eventTypeId)) return notFound();
      return json(200, state.slots ?? { timeZone: q.timeZone, slots: {} });
    }

    if (path === "/google" && method === "GET") return json(200, state.google);
    if (path === "/google/connect" && method === "POST") return json(200, { url: `${origin()}/api/v1/google/callback?code=fake&state=s` });
    if (path === "/google" && method === "PATCH") {
      if (body.targetCalendarId !== undefined) state.google.targetCalendarId = body.targetCalendarId;
      if (body.conflictCalendarIds !== undefined) for (const c of state.google.calendars) c.checkConflicts = body.conflictCalendarIds.includes(c.id);
      return json(200, state.google);
    }
    if (path === "/google/sync-calendars" && method === "POST") return json(200, state.google);
    if (path === "/google" && method === "DELETE") {
      state.google = { connected: false, status: null, email: null, targetCalendarId: null, calendars: [] };
      return json(204, null);
    }

    if (path.startsWith("/admin/")) {
      if (state.me.role !== "admin") return json(403, { error: "forbidden", message: "This action requires an admin account" });
      if (path === "/admin/users" && method === "GET") return json(200, { items: state.users });
      if (path === "/admin/users" && method === "POST") {
        const email = String(body.email).toLowerCase();
        if (state.users.some((u) => u.email === email)) return json(409, { error: "conflict", message: "A user with this email already exists" });
        const user = { id: randomUUID(), name: body.name, email, username: email.split("@")[0], role: body.role ?? "user", createdAt: now, hasPassword: typeof body.password === "string", googleSignInLinked: false, calendarConnected: false, upcomingBookings: 0 };
        state.users.push(user);
        return json(201, user);
      }
      if (path === "/admin/settings" && method === "GET") return json(200, state.settings);
      if (path === "/admin/settings" && method === "PATCH") {
        state.settings = { signupOpen: body.signupOpen };
        return json(200, state.settings);
      }
      const um = /^\/admin\/users\/([^/]+)$/.exec(path);
      const user = um && state.users.find((u) => u.id === um[1]);
      if (!user) return notFound();
      const admins = state.users.filter((u) => u.role === "admin").length;
      if (method === "PATCH") {
        if (user.role === "admin" && body.role === "user" && admins <= 1) return json(409, { error: "conflict", message: "At least one admin must remain" });
        Object.assign(user, body);
        return json(200, user);
      }
      if (method === "DELETE") {
        if (user.id === state.me.id) return json(409, { error: "conflict", message: "You cannot delete your own account" });
        state.users = state.users.filter((u) => u !== user);
        return json(204, null);
      }
      return notFound();
    }

    if (path === "/tokens" && method === "GET") return json(200, { items: state.tokens });
    if (path === "/tokens" && method === "POST") {
      const item = { id: randomUUID(), name: body.name, prefix: "vcal_1234567", createdAt: now, lastUsedAt: null };
      state.tokens.push(item);
      return json(201, { token: `vcal_${"1234567".padEnd(48, "f")}`, item });
    }
    m = /^\/tokens\/([^/]+)$/.exec(path);
    if (m && method === "DELETE") {
      const index = state.tokens.findIndex((t) => t.id === m[1]);
      if (index === -1) return notFound();
      state.tokens.splice(index, 1);
      return json(204, null);
    }
    return notFound();
  }

  return { state, handle };
}
