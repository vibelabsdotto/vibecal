import { eq } from 'drizzle-orm';
import request from 'supertest';
import { newBookingUid, newId, nowIso } from '../common/ids';
import { bookings, eventTypes, googleConnections } from '../database/schema';
import {
  FAKE_GOOGLE_EMAIL,
  type FakeGoogleClient,
} from '../google/fake-google-client';
import { GoogleApiError, googleEventId } from '../google/google-client';
import { GoogleService } from '../google/google.service';
import { connectGoogle, fakeGoogle } from '../google/google.testing';
import {
  createTestApp,
  signUpUser,
  type TestApp,
  type TestUser,
} from '../testing/test-app';

const DAY = 86_400_000;
const TZ = 'Europe/Berlin';

/** A weekday at least three days ahead (UTC date), inside the default 60-day window. */
function upcomingWeekday(offsetDays = 3): string {
  let date = new Date(Date.now() + offsetDays * DAY);
  while (date.getUTCDay() === 0 || date.getUTCDay() === 6) {
    date = new Date(date.getTime() + DAY);
  }
  return date.toISOString().slice(0, 10);
}

let ipCounter = 0;
/** Fresh client IP per request so the public rate limits do not interfere. */
function ip(): string {
  ipCounter += 1;
  return `10.${(ipCounter >> 16) & 255}.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
}

describe('public booking flow (e2e, fake Google)', () => {
  let t: TestApp;
  let fake: FakeGoogleClient;
  let host: TestUser;
  let other: TestUser;
  const day = upcomingWeekday();

  const pub = () => ({
    get: (path: string) =>
      request(t.server).get(path).set('X-Forwarded-For', ip()),
    post: (path: string) =>
      request(t.server).post(path).set('X-Forwarded-For', ip()),
  });

  async function slots(
    username = host.username,
    extra: Record<string, string> = {},
  ) {
    const res = await pub()
      .get(`/api/v1/public/users/${username}/event-types/30min/slots`)
      .query({ from: day, to: day, timeZone: TZ, ...extra });
    expect(res.status).toBe(200);
    return (res.body.slots[day] ?? []) as string[];
  }

  function bookingBody(start: string, extra: Record<string, unknown> = {}) {
    return {
      username: host.username,
      slug: '30min',
      start,
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      notes: 'About the engine',
      timeZone: 'America/New_York',
      ...extra,
    };
  }

  function book(start: string, extra: Record<string, unknown> = {}) {
    return pub()
      .post('/api/v1/public/bookings')
      .send(bookingBody(start, extra));
  }

  beforeAll(async () => {
    t = await createTestApp({
      env: {
        GOOGLE_MODE: 'fake',
        BOOKING_LIMIT_PER_ATTENDEE: '100',
        BOOKING_LIMIT_PER_HOUR: '1000',
      },
    });
    fake = fakeGoogle(t);
    host = await signUpUser(t, { name: 'Grace Host', timeZone: TZ });
    other = await signUpUser(t, { name: 'Other Host', timeZone: TZ });
  });

  afterAll(async () => {
    await t.close();
  });

  it('hosts without Google are not bookable', async () => {
    const profile = await pub().get(`/api/v1/public/users/${host.username}`);
    expect(profile.status).toBe(200);
    expect(profile.body).toEqual({
      user: {
        name: 'Grace Host',
        username: host.username,
        timeZone: TZ,
        locale: 'de',
        available: false,
      },
      eventTypes: [
        {
          slug: '30min',
          title: '30 Minute Meeting',
          description: '',
          durationMinutes: 30,
        },
      ],
    });
    const res = await pub()
      .get(`/api/v1/public/users/${host.username}/event-types/30min/slots`)
      .query({ from: day, to: day, timeZone: TZ });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('calendar_not_connected');
  });

  it('connects Google for both hosts', async () => {
    expect(await connectGoogle(t, host)).toContain('google=connected');
    expect(await connectGoogle(t, other)).toContain('google=connected');
    const profile = await pub().get(`/api/v1/public/users/${host.username}`);
    expect(profile.body.user.available).toBe(true);
  });

  it('public event type page and unknown users/slugs', async () => {
    const res = await pub().get(
      `/api/v1/public/users/${host.username}/event-types/30min`,
    );
    expect(res.body).toEqual({
      user: expect.objectContaining({
        username: host.username,
        available: true,
      }),
      eventType: {
        slug: '30min',
        title: '30 Minute Meeting',
        description: '',
        durationMinutes: 30,
        bookingWindowDays: 60,
      },
    });
    expect((await pub().get('/api/v1/public/users/nobody-here')).status).toBe(
      404,
    );
    expect(
      (
        await pub().get(
          `/api/v1/public/users/${host.username}/event-types/nope`,
        )
      ).status,
    ).toBe(404);
  });

  it('validates the slot query', async () => {
    const base = `/api/v1/public/users/${host.username}/event-types/30min/slots`;
    const tooLong = await pub()
      .get(base)
      .query({ from: '2026-01-01', to: '2026-03-01' });
    expect(tooLong.status).toBe(400);
    const badTz = await pub()
      .get(base)
      .query({ from: day, to: day, timeZone: 'Mars/Base' });
    expect(badTz.status).toBe(400);
    const badDate = await pub().get(base).query({ from: 'tomorrow', to: day });
    expect(badDate.status).toBe(400);
  });

  /** Direct changes to the fake bypass VibeCal, so drop the free/busy cache. */
  const invalidateBusy = (user: TestUser = host) =>
    t.app.get(GoogleService).invalidateBusy(user.id);

  it('slots are the working hours minus Google busy time on conflict calendars', async () => {
    const free = await slots();
    expect(free).toHaveLength(16);
    fake.busy.push(
      {
        calendarId: FAKE_GOOGLE_EMAIL,
        start: Date.parse(free[2]),
        end: Date.parse(free[2]) + 30 * 60_000,
      },
      {
        calendarId: 'en.german#holiday@group.v.calendar.google.com',
        start: Date.parse(free[5]),
        end: Date.parse(free[5]) + 30 * 60_000,
      },
    );
    invalidateBusy();
    const now = await slots();
    expect(now).toHaveLength(15);
    expect(now).not.toContain(free[2]);
    expect(now).toContain(free[5]);
    fake.busy.length = 0;
    invalidateBusy();
  });

  it('authenticated GET /v1/slots matches the public slots', async () => {
    const type = t.database.db
      .select()
      .from(eventTypes)
      .where(eq(eventTypes.userId, host.id))
      .get()!;
    const res = await request(t.server)
      .get('/api/v1/slots')
      .set('Cookie', host.cookie)
      .query({ eventTypeId: type.id, from: day, to: day });
    expect(res.status).toBe(200);
    expect(res.body.timeZone).toBe(TZ);
    expect(res.body.slots[day]).toEqual(await slots());
    const foreign = await request(t.server)
      .get('/api/v1/slots')
      .set('Cookie', other.cookie)
      .query({ eventTypeId: type.id, from: day, to: day });
    expect(foreign.status).toBe(404);
  });

  let booked: { uid: string; startTime: string };

  it('books a slot: Google event with attendee and Meet, slot disappears', async () => {
    const [start] = await slots();
    const res = await book(start);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      uid: expect.stringMatching(/^[A-Za-z0-9_-]{32}$/),
      title: '30 Minute Meeting – Ada Lovelace',
      startTime: start,
      endTime: new Date(Date.parse(start) + 30 * 60_000).toISOString(),
      status: 'accepted',
      meetUrl: expect.stringMatching(
        /^https:\/\/meet\.google\.com\/fake-[a-z]{4}-[a-z]{3}$/,
      ),
      host: { name: 'Grace Host', username: host.username, timeZone: TZ },
      attendee: {
        name: 'Ada Lovelace',
        email: 'ada@example.com',
        timeZone: 'America/New_York',
      },
      eventType: {
        slug: '30min',
        title: '30 Minute Meeting',
        durationMinutes: 30,
      },
      cancellationReason: '',
      canChange: true,
    });
    booked = res.body;

    const events = [...fake.events.values()];
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      calendarId: FAKE_GOOGLE_EMAIL,
      summary: '30 Minute Meeting – Ada Lovelace',
      description: `Booked with VibeCal.\n\nManage booking: ${t.config.webUrl}/booking/${booked.uid}`,
      timeZone: TZ,
      attendee: { email: 'ada@example.com', name: 'Ada Lovelace' },
      id: googleEventId(booked.uid),
      requestId: booked.uid,
      meetUrl: res.body.meetUrl,
    });
    expect(events[0].start.toISOString()).toBe(start);

    expect(await slots()).not.toContain(start);
  });

  it('public payloads never contain the host email or Google tokens', async () => {
    const payloads = await Promise.all([
      pub().get(`/api/v1/public/users/${host.username}`),
      pub().get(`/api/v1/public/users/${host.username}/event-types/30min`),
      pub().get(`/api/v1/public/bookings/${booked.uid}`),
    ]);
    for (const res of payloads) {
      expect(res.status).toBe(200);
      const text = JSON.stringify(res.body);
      expect(text).not.toContain(host.email);
      expect(text).not.toContain(FAKE_GOOGLE_EMAIL);
      expect(text).not.toMatch(
        /fake-(access|refresh)-|googleEventId|access_token/,
      );
    }
  });

  it('the host sees the full booking', async () => {
    const res = await request(t.server)
      .get(`/api/v1/bookings/${booked.uid}`)
      .set('Cookie', host.cookie);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: expect.any(String),
      uid: booked.uid,
      title: '30 Minute Meeting – Ada Lovelace',
      startTime: booked.startTime,
      endTime: expect.any(String),
      status: 'accepted',
      attendee: {
        name: 'Ada Lovelace',
        email: 'ada@example.com',
        timeZone: 'America/New_York',
        locale: 'de',
      },
      notes: 'About the engine',
      eventType: {
        id: expect.any(String),
        slug: '30min',
        title: '30 Minute Meeting',
      },
      meetUrl: expect.stringContaining('https://meet.google.com/fake-'),
      googleEventId: googleEventId(booked.uid),
      googleSyncPending: false,
      cancellationReason: '',
      cancelledBy: null,
      rescheduleCount: 0,
      manageUrl: `${t.config.webUrl}/booking/${booked.uid}`,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    const byId = await request(t.server)
      .get(`/api/v1/bookings/${res.body.id}`)
      .set('Cookie', host.cookie);
    expect(byId.body.uid).toBe(booked.uid);
  });

  it('booking the same slot again answers 409 slot_unavailable', async () => {
    const res = await book(booked.startTime, {
      email: 'bob@example.com',
      name: 'Bob',
    });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('slot_unavailable');
  });

  it('rejects starts that are not slots', async () => {
    const [start] = await slots();
    const offGrid = new Date(Date.parse(start) + 10 * 60_000).toISOString();
    expect((await book(offGrid)).body.error).toBe('slot_unavailable');
    const saturday = new Date(
      Date.parse(start) + DAY * ((6 - new Date(start).getUTCDay() + 7) % 7),
    );
    expect((await book(saturday.toISOString())).status).toBe(409);
  });

  it('two parallel requests for one slot: exactly one succeeds', async () => {
    const [, start] = await slots();
    const before = fake.events.size;
    const results = await Promise.all([
      book(start, { email: 'p1@example.com' }),
      book(start, { email: 'p2@example.com' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(fake.events.size).toBe(before + 1);
    const rows = t.database.db
      .select()
      .from(bookings)
      .where(eq(bookings.startTime, start))
      .all();
    expect(rows).toHaveLength(1);
  });

  it('honeypot: a filled website field answers 400 and writes nothing', async () => {
    const [start] = await slots();
    const before = fake.events.size;
    const res = await book(start, { website: 'https://spam.example' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('bad_request');
    expect(fake.events.size).toBe(before);
    expect(await slots()).toContain(start);
  });

  it('validates the booking body', async () => {
    const [start] = await slots();
    expect((await book(start, { email: 'not-an-email' })).status).toBe(400);
    expect((await book(start, { name: '   ' })).status).toBe(400);
    expect((await book(start, { timeZone: 'Nowhere/City' })).status).toBe(400);
    expect((await book('next tuesday')).status).toBe(400);
    expect((await book(start, { slug: 'missing' })).status).toBe(404);
  });

  it('a Google failure while creating the event stores nothing and answers 503', async () => {
    const [start] = await slots();
    const spy = jest
      .spyOn(fake, 'insertEvent')
      .mockRejectedValueOnce(new GoogleApiError(500, 'backendError'));
    const count = t.database.db.select().from(bookings).all().length;
    const deleted = fake.deletedEventIds.length;
    const res = await book(start);
    const attempted = spy.mock.calls[0]?.[2];
    spy.mockRestore();
    expect(res.status).toBe(503);
    expect(res.body.error).toBe('calendar_unavailable');
    expect(t.database.db.select().from(bookings).all()).toHaveLength(count);
    expect(attempted?.id).toMatch(/^vc[0-9a-f]{64}$/);
    expect(fake.deletedEventIds.slice(deleted)).toEqual([attempted?.id]);
  });

  it('reschedules: same row and Google event, new time, count + 1', async () => {
    const withOwn = await slots(host.username, { rescheduleUid: booked.uid });
    expect(withOwn).toContain(booked.startTime);
    const free = await slots();
    const target = free[free.length - 1];
    const event = [...fake.events.values()].find(
      (e) => e.requestId === booked.uid,
    )!;

    const res = await book(target, { rescheduleUid: booked.uid });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      uid: booked.uid,
      startTime: target,
      status: 'accepted',
    });

    const moved = fake.events.get(event.id)!;
    expect(moved.start.toISOString()).toBe(target);
    expect(res.body.meetUrl).toBe(event.meetUrl);

    const host1 = await request(t.server)
      .get(`/api/v1/bookings/${booked.uid}`)
      .set('Cookie', host.cookie);
    expect(host1.body.rescheduleCount).toBe(1);
    expect(host1.body.googleEventId).toBe(event.id);

    const after = await slots();
    expect(after).toContain(booked.startTime);
    expect(after).not.toContain(target);
    booked = res.body;
  });

  it('rescheduling recreates the Google event when it was deleted in Google', async () => {
    const event = [...fake.events.values()].find(
      (e) => e.requestId === booked.uid,
    )!;
    fake.events.delete(event.id);
    const free = await slots();
    const res = await book(free[0], { rescheduleUid: booked.uid });
    expect(res.status).toBe(201);
    const recreated = [...fake.events.values()].find(
      (e) => e.requestId === `${booked.uid}-r2`,
    )!;
    expect(recreated.id).toBe(googleEventId(`${booked.uid}-r2`));
    expect(recreated.id).not.toBe(event.id);
    expect(recreated.start.toISOString()).toBe(free[0]);
    expect(res.body.meetUrl).toBe(recreated.meetUrl);
    booked = res.body;
  });

  it('cannot reschedule a booking of another host', async () => {
    const [start] = await slots(other.username);
    const res = await pub()
      .post('/api/v1/public/bookings')
      .send(
        bookingBody(start, {
          username: other.username,
          rescheduleUid: booked.uid,
        }),
      );
    expect(res.status).toBe(404);
  });

  it('the attendee cancels: Google event deleted, booking cancelled, slot free', async () => {
    const event = [...fake.events.values()].find((e) =>
      e.requestId.startsWith(booked.uid),
    )!;
    const res = await pub()
      .post(`/api/v1/public/bookings/${booked.uid}/cancel`)
      .send({ reason: 'Conflict came up' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      uid: booked.uid,
      status: 'cancelled',
      cancellationReason: 'Conflict came up',
      canChange: false,
    });
    expect(fake.deletedEventIds).toContain(event.id);
    expect(fake.events.has(event.id)).toBe(false);
    const hostView = await request(t.server)
      .get(`/api/v1/bookings/${booked.uid}`)
      .set('Cookie', host.cookie);
    expect(hostView.body.cancelledBy).toBe('attendee');
    expect(await slots()).toContain(booked.startTime);
  });

  it('cancelled bookings cannot be cancelled or rescheduled again (409)', async () => {
    const cancel = await pub()
      .post(`/api/v1/public/bookings/${booked.uid}/cancel`)
      .send({});
    expect(cancel.status).toBe(409);
    expect(cancel.body.error).toBe('conflict');
    const [start] = await slots();
    const reschedule = await book(start, { rescheduleUid: booked.uid });
    expect(reschedule.status).toBe(409);
    const host1 = await request(t.server)
      .post(`/api/v1/bookings/${booked.uid}/cancel`)
      .set('Cookie', host.cookie)
      .send({});
    expect(host1.status).toBe(409);
  });

  it('the host cancels: cancelledBy host and the Google event is deleted', async () => {
    const [start] = await slots();
    const created = await book(start, {
      email: 'carol@example.com',
      name: 'Carol',
    });
    expect(created.status).toBe(201);
    const event = [...fake.events.values()].find(
      (e) => e.requestId === created.body.uid,
    )!;
    const hostRow = await request(t.server)
      .get(`/api/v1/bookings/${created.body.uid}`)
      .set('Cookie', host.cookie);

    const foreign = await request(t.server)
      .post(`/api/v1/bookings/${hostRow.body.id}/cancel`)
      .set('Cookie', other.cookie)
      .send({});
    expect(foreign.status).toBe(404);

    const res = await request(t.server)
      .post(`/api/v1/bookings/${hostRow.body.id}/cancel`)
      .set('Cookie', host.cookie)
      .send({ reason: 'Sick' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: 'cancelled',
      cancelledBy: 'host',
      cancellationReason: 'Sick',
    });
    expect(fake.deletedEventIds).toContain(event.id);
  });

  it('past bookings cannot be changed', async () => {
    const uid = newBookingUid();
    const now = nowIso();
    t.database.db
      .insert(bookings)
      .values({
        id: newId(),
        uid,
        userId: host.id,
        eventTypeId: null,
        title: 'Old meeting',
        startTime: new Date(Date.now() - 2 * DAY).toISOString(),
        endTime: new Date(Date.now() - 2 * DAY + 1800_000).toISOString(),
        attendeeName: 'Old',
        attendeeEmail: 'old@example.com',
        attendeeTimeZone: TZ,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    const view = await pub().get(`/api/v1/public/bookings/${uid}`);
    expect(view.body).toMatchObject({ canChange: false, eventType: null });
    expect(
      (await pub().post(`/api/v1/public/bookings/${uid}/cancel`).send({}))
        .status,
    ).toBe(409);
    expect(
      (
        await request(t.server)
          .post(`/api/v1/bookings/${uid}/cancel`)
          .set('Cookie', host.cookie)
          .send({})
      ).status,
    ).toBe(409);
    const [start] = await slots();
    expect((await book(start, { rescheduleUid: uid })).status).toBe(409);
  });

  it('lists bookings per status with ordering and cursor pagination', async () => {
    const free = await slots();
    for (const [index, start] of free.slice(0, 3).entries()) {
      expect(
        (await book(start, { email: `list-${index}@example.com` })).status,
      ).toBe(201);
    }
    const all = await request(t.server)
      .get('/api/v1/bookings')
      .set('Cookie', host.cookie);
    expect(all.status).toBe(200);
    const upcoming = all.body.items as {
      id: string;
      startTime: string;
      status: string;
    }[];
    expect(upcoming.length).toBeGreaterThanOrEqual(4);
    expect(upcoming.every((b) => b.status === 'accepted')).toBe(true);
    expect(upcoming.map((b) => b.startTime)).toEqual(
      [...upcoming.map((b) => b.startTime)].sort(),
    );
    expect(all.body.nextCursor).toBeNull();

    const first = await request(t.server)
      .get('/api/v1/bookings')
      .query({ limit: 2 })
      .set('Cookie', host.cookie);
    expect(first.body.items).toHaveLength(2);
    expect(first.body.nextCursor).toEqual(expect.any(String));
    const second = await request(t.server)
      .get('/api/v1/bookings')
      .query({ limit: 2, cursor: first.body.nextCursor })
      .set('Cookie', host.cookie);
    expect(
      [...first.body.items, ...second.body.items].map(
        (b: { id: string }) => b.id,
      ),
    ).toEqual(upcoming.slice(0, 4).map((b) => b.id));

    const cancelled = await request(t.server)
      .get('/api/v1/bookings')
      .query({ status: 'cancelled' })
      .set('Cookie', host.cookie);
    const cancelledStarts = (
      cancelled.body.items as { startTime: string; status: string }[]
    ).map((b) => b.startTime);
    expect(cancelled.body.items.length).toBeGreaterThanOrEqual(2);
    expect(cancelledStarts).toEqual([...cancelledStarts].sort().reverse());

    const past = await request(t.server)
      .get('/api/v1/bookings')
      .query({ status: 'past' })
      .set('Cookie', host.cookie);
    expect(past.body.items.map((b: { title: string }) => b.title)).toEqual([
      'Old meeting',
    ]);

    const bad = await request(t.server)
      .get('/api/v1/bookings')
      .query({ limit: 500 })
      .set('Cookie', host.cookie);
    expect(bad.status).toBe(400);
    const badCursor = await request(t.server)
      .get('/api/v1/bookings')
      .query({ cursor: 'garbage' })
      .set('Cookie', host.cookie);
    expect(badCursor.status).toBe(400);
  });

  it('tenant isolation: other hosts see none of these bookings', async () => {
    const list = await request(t.server)
      .get('/api/v1/bookings')
      .set('Cookie', other.cookie);
    expect(list.body.items).toEqual([]);
    const get = await request(t.server)
      .get(`/api/v1/bookings/${booked.uid}`)
      .set('Cookie', other.cookie);
    expect(get.status).toBe(404);
    expect((await request(t.server).get('/api/v1/bookings')).status).toBe(401);
  });

  it('an invalid Google grant makes the host unavailable (409 calendar_not_connected)', async () => {
    t.database.db
      .update(googleConnections)
      .set({ expiresAt: new Date(Date.now() - 1000).toISOString() })
      .where(eq(googleConnections.userId, other.id))
      .run();
    invalidateBusy(other);
    fake.invalidGrant = true;
    try {
      const res = await pub()
        .get(`/api/v1/public/users/${other.username}/event-types/30min/slots`)
        .query({ from: day, to: day, timeZone: TZ });
      expect(res.status).toBe(409);
      expect(res.body.error).toBe('calendar_not_connected');
    } finally {
      fake.invalidGrant = false;
    }
    const profile = await pub().get(`/api/v1/public/users/${other.username}`);
    expect(profile.body.user.available).toBe(false);
  });

  it('a Google outage answers 503 instead of unchecked slots', async () => {
    fake.failure = new Error('down');
    try {
      const res = await pub()
        .get(`/api/v1/public/users/${host.username}/event-types/30min/slots`)
        .query({ from: day, to: day, timeZone: TZ });
      expect(res.status).toBe(503);
      expect(res.body.error).toBe('calendar_unavailable');
    } finally {
      fake.failure = null;
    }
  });

  it('rate-limits booking writes to 10 per minute per IP', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      const res = await request(t.server)
        .post('/api/v1/public/bookings')
        .set('X-Forwarded-For', '203.0.113.7')
        .send(bookingBody('2020-01-01T00:00:00Z', { website: 'bot' }));
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 400)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});
