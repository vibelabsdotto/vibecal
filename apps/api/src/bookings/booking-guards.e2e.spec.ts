import { eq } from 'drizzle-orm';
import request from 'supertest';
import { bookings } from '../database/schema';
import type { FakeGoogleClient } from '../google/fake-google-client';
import { connectGoogle, fakeGoogle } from '../google/google.testing';
import { TurnstileClient } from '../public/turnstile';
import {
  createTestApp,
  signUpUser,
  type TestApp,
  type TestUser,
} from '../testing/test-app';

const DAY = 86_400_000;
const MINUTE = 60_000;
const TZ = 'Europe/Berlin';

/** A weekday at least `offsetDays` ahead (UTC date). */
function upcomingWeekday(offsetDays = 3): string {
  let date = new Date(Date.now() + offsetDays * DAY);
  while (date.getUTCDay() === 0 || date.getUTCDay() === 6) {
    date = new Date(date.getTime() + DAY);
  }
  return date.toISOString().slice(0, 10);
}

let ipCounter = 0;
function ip(): string {
  ipCounter += 1;
  return `10.9.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
}

function harness(getApp: () => TestApp, getHost: () => TestUser) {
  const day = upcomingWeekday();
  async function slots(slug = '30min', on = day): Promise<string[]> {
    const res = await request(getApp().server)
      .get(
        `/api/v1/public/users/${getHost().username}/event-types/${slug}/slots`,
      )
      .set('X-Forwarded-For', ip())
      .query({ from: on, to: on, timeZone: TZ });
    expect(res.status).toBe(200);
    return (res.body.slots[on] ?? []) as string[];
  }
  function book(start: string, extra: Record<string, unknown> = {}) {
    return request(getApp().server)
      .post('/api/v1/public/bookings')
      .set('X-Forwarded-For', ip())
      .send({
        username: getHost().username,
        slug: '30min',
        start,
        name: 'Ada Lovelace',
        email: 'ada@example.com',
        timeZone: TZ,
        ...extra,
      });
  }
  function cancel(uid: string) {
    return request(getApp().server)
      .post(`/api/v1/public/bookings/${uid}/cancel`)
      .set('X-Forwarded-For', ip())
      .send({});
  }
  return { day, slots, book, cancel };
}

describe('booking limits against invitation spam (e2e)', () => {
  let t: TestApp;
  let host: TestUser;
  const { slots, book, cancel } = harness(
    () => t,
    () => host,
  );

  beforeAll(async () => {
    t = await createTestApp({
      env: {
        GOOGLE_MODE: 'fake',
        BOOKING_LIMIT_PER_ATTENDEE: '2',
        BOOKING_LIMIT_PER_HOUR: '4',
      },
    });
    host = await signUpUser(t, { timeZone: TZ });
    await connectGoogle(t, host);
  });

  afterAll(async () => {
    await t.close();
  });

  it('allows at most BOOKING_LIMIT_PER_ATTENDEE accepted future bookings per email (case-insensitive)', async () => {
    const free = await slots();
    const first = await book(free[0]);
    expect(first.status).toBe(201);
    expect((await book(free[1], { email: 'ADA@example.com' })).status).toBe(
      201,
    );
    const third = await book(free[2]);
    expect(third.status).toBe(429);
    expect(third.body.error).toBe('booking_limit');
    expect(third.body.message).toEqual(expect.any(String));

    expect((await cancel(first.body.uid)).status).toBe(200);
    expect((await book(free[2])).status).toBe(201);
  });

  it('allows at most BOOKING_LIMIT_PER_HOUR bookings per host and hour, cancelled ones included', async () => {
    const free = await slots();
    expect((await book(free[0], { email: 'grace@example.com' })).status).toBe(
      201,
    );
    const blocked = await book(free[1], { email: 'linus@example.com' });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBe('booking_limit');
    expect(t.database.db.select().from(bookings).all()).toHaveLength(4);

    t.database.db
      .update(bookings)
      .set({ createdAt: new Date(Date.now() - 61 * MINUTE).toISOString() })
      .run();
    expect((await book(free[1], { email: 'linus@example.com' })).status).toBe(
      201,
    );
  });

  it('a reschedule is not counted against the attendee limit', async () => {
    const own = t.database.db
      .select()
      .from(bookings)
      .where(eq(bookings.status, 'accepted'))
      .all()
      .filter((row) => row.attendeeEmail.toLowerCase() === 'ada@example.com');
    expect(own).toHaveLength(2);
    const free = await slots();
    const res = await book(free[free.length - 1], {
      rescheduleUid: own[0].uid,
    });
    expect(res.status).toBe(201);
  });
});

describe('reschedule limit against update spam (e2e)', () => {
  let t: TestApp;
  let host: TestUser;
  const { slots, book } = harness(
    () => t,
    () => host,
  );

  beforeAll(async () => {
    t = await createTestApp({
      env: { GOOGLE_MODE: 'fake', BOOKING_RESCHEDULE_LIMIT: '2' },
    });
    host = await signUpUser(t, { timeZone: TZ });
    await connectGoogle(t, host);
  });

  afterAll(async () => {
    await t.close();
  });

  it('allows BOOKING_RESCHEDULE_LIMIT reschedules per booking, then answers 429 booking_limit', async () => {
    const free = await slots();
    const created = await book(free[0]);
    expect(created.status).toBe(201);
    const uid = created.body.uid as string;
    expect((await book(free[1], { rescheduleUid: uid })).status).toBe(201);
    expect((await book(free[2], { rescheduleUid: uid })).status).toBe(201);
    const blocked = await book(free[3], { rescheduleUid: uid });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBe('booking_limit');
    const row = t.database.db
      .select()
      .from(bookings)
      .where(eq(bookings.uid, uid))
      .get()!;
    expect(row.rescheduleCount).toBe(2);
    expect(row.startTime).toBe(free[2]);
  });
});

describe('Google event content, sync state and caches (e2e)', () => {
  let t: TestApp;
  let fake: FakeGoogleClient;
  let host: TestUser;
  const { slots, book, cancel } = harness(
    () => t,
    () => host,
  );

  beforeAll(async () => {
    t = await createTestApp({ env: { GOOGLE_MODE: 'fake' } });
    fake = fakeGoogle(t);
    host = await signUpUser(t, { timeZone: TZ });
    await connectGoogle(t, host);
  });

  afterAll(async () => {
    await t.close();
  });

  it('keeps notes out of Google and strips URLs and line breaks from the name', async () => {
    const [start] = await slots();
    const res = await book(start, {
      name: 'Ada\nClaim your prize https://evil.example/x',
      email: 'victim@example.com',
      notes: 'Click https://evil.example now',
    });
    expect(res.status).toBe(201);
    const event = [...fake.events.values()].find(
      (e) => e.requestId === res.body.uid,
    )!;
    expect(event.summary).toBe('30 Minute Meeting – Ada Claim your prize');
    expect(event.attendee.name).toBe('Ada Claim your prize');
    expect(event.description).not.toContain('evil');
    expect(event.description).toContain(`/booking/${res.body.uid}`);

    const hostView = await request(t.server)
      .get(`/api/v1/bookings/${res.body.uid}`)
      .set('Cookie', host.cookie);
    expect(hostView.body.notes).toBe('Click https://evil.example now');
    expect(hostView.body.attendee.name).toBe(
      'Ada\nClaim your prize https://evil.example/x',
    );
  });

  it('caches free/busy for 60 s and invalidates it on booking writes and Google settings', async () => {
    await slots();
    const calls = fake.freeBusyCalls;
    const cached = await slots();
    expect(fake.freeBusyCalls).toBe(calls);

    const booked = await book(cached[0], { email: 'c1@example.com' });
    expect(booked.status).toBe(201);
    const afterBook = fake.freeBusyCalls;
    expect(afterBook).toBe(calls + 1);
    expect(await slots()).not.toContain(cached[0]);
    expect(fake.freeBusyCalls).toBe(afterBook + 1);

    await slots();
    expect(fake.freeBusyCalls).toBe(afterBook + 1);
    const patched = await request(t.server)
      .patch('/api/v1/google')
      .set('Cookie', host.cookie)
      .send({ conflictCalendarIds: ['fake@example.com'] });
    expect(patched.status).toBe(200);
    await slots();
    expect(fake.freeBusyCalls).toBe(afterBook + 2);

    expect((await cancel(booked.body.uid)).status).toBe(200);
    expect(await slots()).toContain(cached[0]);
    expect(fake.freeBusyCalls).toBe(afterBook + 3);
  });

  it('existing bookings block their own event type buffers', async () => {
    const created = await request(t.server)
      .post('/api/v1/event-types')
      .set('Cookie', host.cookie)
      .send({
        title: 'Buffered',
        slug: 'buffered',
        durationMinutes: 30,
        bufferBeforeMinutes: 15,
        bufferAfterMinutes: 30,
      });
    expect(created.status).toBe(201);
    const on = upcomingWeekday(5);
    const before = await slots('30min', on);
    const start = before[6];
    const res = await book(start, {
      slug: 'buffered',
      email: 'buffer@example.com',
    });
    expect(res.status).toBe(201);
    const after = await slots('30min', on);
    const at = (offset: number) =>
      new Date(Date.parse(start) + offset * MINUTE).toISOString();
    expect(after).not.toContain(at(-30));
    expect(after).not.toContain(at(0));
    expect(after).not.toContain(at(30));
    expect(after).toContain(at(-60));
    expect(after).toContain(at(60));
  });

  it('a recreated event gets a new Meet request id and never drops the Meet link', async () => {
    const [start, , target] = await slots('30min', upcomingWeekday(6));
    const res = await book(start, { email: 'meet@example.com' });
    expect(res.status).toBe(201);
    const meetUrl = res.body.meetUrl as string;
    const event = [...fake.events.values()].find(
      (e) => e.requestId === res.body.uid,
    )!;
    fake.events.delete(event.id);

    const spy = jest
      .spyOn(fake, 'insertEvent')
      .mockImplementationOnce((_auth, _calendarId, input) =>
        Promise.resolve({ id: input.id, meetUrl: null }),
      );
    const moved = await book(target, {
      email: 'meet@example.com',
      rescheduleUid: res.body.uid,
    });
    const input = spy.mock.calls[0]?.[2];
    spy.mockRestore();
    expect(moved.status).toBe(201);
    expect(input?.requestId).toBe(`${res.body.uid}-r1`);
    expect(input?.id).not.toBe(event.id);
    expect(moved.body.meetUrl).toBe(meetUrl);
  });

  it('cancelling without a usable Google connection flags googleSyncPending', async () => {
    const [start] = await slots('30min', upcomingWeekday(7));
    const res = await book(start, { email: 'pending@example.com' });
    expect(res.status).toBe(201);
    const host1 = await request(t.server)
      .get(`/api/v1/bookings/${res.body.uid}`)
      .set('Cookie', host.cookie);
    expect(host1.body.googleSyncPending).toBe(false);

    expect(
      (
        await request(t.server)
          .delete('/api/v1/google')
          .set('Cookie', host.cookie)
      ).status,
    ).toBe(204);
    const cancelled = await request(t.server)
      .post(`/api/v1/bookings/${res.body.uid}/cancel`)
      .set('Cookie', host.cookie)
      .send({});
    expect(cancelled.status).toBe(200);
    expect(cancelled.body).toMatchObject({
      status: 'cancelled',
      googleSyncPending: true,
    });
  });
});

describe('Cloudflare Turnstile (e2e)', () => {
  let t: TestApp;
  let host: TestUser;
  const verify = jest.fn((_secret: string, token: string) =>
    Promise.resolve(token === 'good-token'),
  );
  const { slots, book } = harness(
    () => t,
    () => host,
  );

  beforeAll(async () => {
    t = await createTestApp({
      env: { GOOGLE_MODE: 'fake', TURNSTILE_SECRET_KEY: 'test-secret' },
      customize: (builder) =>
        builder.overrideProvider(TurnstileClient).useValue({ verify }),
    });
    host = await signUpUser(t, { timeZone: TZ });
    await connectGoogle(t, host);
  });

  afterAll(async () => {
    await t.close();
  });

  it('requires a valid token for create and reschedule (400 captcha_failed)', async () => {
    const [start, other] = await slots();
    const missing = await book(start);
    expect(missing.status).toBe(400);
    expect(missing.body.error).toBe('captcha_failed');
    const wrong = await book(start, { turnstileToken: 'bad-token' });
    expect(wrong.body.error).toBe('captcha_failed');
    expect(t.database.db.select().from(bookings).all()).toHaveLength(0);

    const ok = await book(start, { turnstileToken: 'good-token' });
    expect(ok.status).toBe(201);
    expect(verify).toHaveBeenLastCalledWith(
      'test-secret',
      'good-token',
      expect.any(String),
    );

    const reschedule = await book(other, { rescheduleUid: ok.body.uid });
    expect(reschedule.body.error).toBe('captcha_failed');
    expect(
      (
        await book(other, {
          rescheduleUid: ok.body.uid,
          turnstileToken: 'good-token',
        })
      ).status,
    ).toBe(201);
  });
});
