import request from 'supertest';
import {
  createTestApp,
  createTestToken,
  signUpUser,
  TEST_WEB_URL,
  type TestApp,
  type TestUser,
} from '../testing/test-app';

describe('event types (e2e)', () => {
  let t: TestApp;
  let a: TestUser;
  let b: TestUser;
  let tokenA: string;

  beforeAll(async () => {
    t = await createTestApp();
    a = await signUpUser(t, { email: 'alice@example.com' });
    b = await signUpUser(t, { email: 'bob@example.com' });
    tokenA = createTestToken(t, a.id);
  });

  afterAll(async () => {
    await t.close();
  });

  const asA = () => ({ Authorization: `Bearer ${tokenA}` });

  it('lists the default event type with the EventType shape', async () => {
    const res = await request(t.server).get('/api/v1/event-types').set(asA());
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([
      {
        id: expect.any(String),
        slug: '30min',
        title: '30 Minute Meeting',
        description: '',
        durationMinutes: 30,
        slotIntervalMinutes: null,
        bufferBeforeMinutes: 0,
        bufferAfterMinutes: 0,
        minimumNoticeMinutes: 120,
        bookingWindowDays: 60,
        scheduleId: null,
        hidden: false,
        position: 0,
        bookingUrl: `${TEST_WEB_URL}/alice/30min`,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      },
    ]);
  });

  it('creates with an auto slug from the title and dedupes it', async () => {
    const first = await request(t.server)
      .post('/api/v1/event-types')
      .set(asA())
      .send({ title: 'Intro Call', durationMinutes: 15 });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({
      slug: 'intro-call',
      title: 'Intro Call',
      durationMinutes: 15,
      bookingUrl: `${TEST_WEB_URL}/alice/intro-call`,
    });
    const second = await request(t.server)
      .post('/api/v1/event-types')
      .set(asA())
      .send({ title: 'Intro  call!', durationMinutes: 15 });
    expect(second.body.slug).toBe('intro-call-2');
    const third = await request(t.server)
      .post('/api/v1/event-types')
      .set(asA())
      .send({ title: 'INTRO CALL', durationMinutes: 15 });
    expect(third.body.slug).toBe('intro-call-3');
  });

  it('creates with every field and an explicit slug', async () => {
    const schedules = await request(t.server)
      .get('/api/v1/schedules')
      .set(asA());
    const scheduleId = schedules.body.items[0].id as string;
    const res = await request(t.server)
      .post('/api/v1/event-types')
      .set(asA())
      .send({
        title: 'Deep Dive',
        slug: 'deep-dive',
        description: 'Bring questions.',
        durationMinutes: 90,
        slotIntervalMinutes: 30,
        bufferBeforeMinutes: 10,
        bufferAfterMinutes: 240,
        minimumNoticeMinutes: 43200,
        bookingWindowDays: 365,
        scheduleId,
        hidden: true,
        position: 5,
      });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      slug: 'deep-dive',
      description: 'Bring questions.',
      slotIntervalMinutes: 30,
      bufferBeforeMinutes: 10,
      bufferAfterMinutes: 240,
      minimumNoticeMinutes: 43200,
      bookingWindowDays: 365,
      scheduleId,
      hidden: true,
      position: 5,
    });
  });

  it('orders by position, then createdAt', async () => {
    const res = await request(t.server).get('/api/v1/event-types').set(asA());
    expect(res.body.items.map((i: { slug: string }) => i.slug)).toEqual([
      '30min',
      'intro-call',
      'intro-call-2',
      'intro-call-3',
      'deep-dive',
    ]);
  });

  it('rejects out-of-range values with field details', async () => {
    const res = await request(t.server)
      .post('/api/v1/event-types')
      .set(asA())
      .send({
        title: '',
        slug: 'Not A Slug',
        description: 'x'.repeat(2001),
        durationMinutes: 4,
        slotIntervalMinutes: 481,
        bufferBeforeMinutes: -1,
        bufferAfterMinutes: 241,
        minimumNoticeMinutes: 43201,
        bookingWindowDays: 0,
        hidden: 'yes',
        unknown: 1,
      });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('bad_request');
    expect(Object.keys(res.body.details).sort()).toEqual([
      'bookingWindowDays',
      'bufferAfterMinutes',
      'bufferBeforeMinutes',
      'description',
      'durationMinutes',
      'hidden',
      'minimumNoticeMinutes',
      'slotIntervalMinutes',
      'slug',
      'title',
      'unknown',
    ]);

    const missing = await request(t.server)
      .post('/api/v1/event-types')
      .set(asA())
      .send({});
    expect(Object.keys(missing.body.details).sort()).toEqual([
      'durationMinutes',
      'title',
    ]);

    for (const slug of ['-a', 'a--b', 'a-', 'x'.repeat(61), 'ä']) {
      const bad = await request(t.server)
        .post('/api/v1/event-types')
        .set(asA())
        .send({ title: 'x', slug, durationMinutes: 30 });
      expect(bad.status).toBe(400);
      expect(bad.body.details).toHaveProperty('slug');
    }
  });

  it('rejects a taken slug with 409 on create and update', async () => {
    const create = await request(t.server)
      .post('/api/v1/event-types')
      .set(asA())
      .send({ title: 'Dup', slug: '30min', durationMinutes: 30 });
    expect(create.status).toBe(409);
    expect(create.body.error).toBe('conflict');

    const list = await request(t.server).get('/api/v1/event-types').set(asA());
    const intro = list.body.items.find(
      (i: { slug: string }) => i.slug === 'intro-call',
    );
    const update = await request(t.server)
      .patch(`/api/v1/event-types/${intro.id}`)
      .set(asA())
      .send({ slug: '30min' });
    expect(update.status).toBe(409);

    const same = await request(t.server)
      .patch(`/api/v1/event-types/${intro.id}`)
      .set(asA())
      .send({ slug: 'intro-call' });
    expect(same.status).toBe(200);
  });

  it('allows the same slug for different users', async () => {
    const res = await request(t.server)
      .post('/api/v1/event-types')
      .set('Cookie', b.cookie)
      .send({ title: 'Intro Call', durationMinutes: 20 });
    expect(res.status).toBe(201);
    expect(res.body.slug).toBe('intro-call');
    expect(res.body.bookingUrl).toBe(`${TEST_WEB_URL}/bob/intro-call`);
  });

  it('gets, patches (incl. nulling nullable fields) and deletes', async () => {
    const created = await request(t.server)
      .post('/api/v1/event-types')
      .set(asA())
      .send({
        title: 'Patch Me',
        durationMinutes: 30,
        slotIntervalMinutes: 15,
      });
    const id = created.body.id as string;

    const got = await request(t.server)
      .get(`/api/v1/event-types/${id}`)
      .set(asA());
    expect(got.status).toBe(200);
    expect(got.body).toEqual(created.body);

    const patched = await request(t.server)
      .patch(`/api/v1/event-types/${id}`)
      .set(asA())
      .send({
        title: 'Patched',
        slug: 'patched',
        slotIntervalMinutes: null,
        hidden: true,
      });
    expect(patched.status).toBe(200);
    expect(patched.body).toMatchObject({
      title: 'Patched',
      slug: 'patched',
      slotIntervalMinutes: null,
      hidden: true,
      durationMinutes: 30,
      bookingUrl: `${TEST_WEB_URL}/alice/patched`,
    });
    expect(patched.body.createdAt).toBe(created.body.createdAt);

    const nullTitle = await request(t.server)
      .patch(`/api/v1/event-types/${id}`)
      .set(asA())
      .send({ title: null, durationMinutes: null });
    expect(nullTitle.status).toBe(400);
    expect(Object.keys(nullTitle.body.details).sort()).toEqual([
      'durationMinutes',
      'title',
    ]);

    const deleted = await request(t.server)
      .delete(`/api/v1/event-types/${id}`)
      .set(asA());
    expect(deleted.status).toBe(204);
    const gone = await request(t.server)
      .get(`/api/v1/event-types/${id}`)
      .set(asA());
    expect(gone.status).toBe(404);
  });

  it('rejects a schedule that does not belong to the user', async () => {
    const bSchedules = await request(t.server)
      .get('/api/v1/schedules')
      .set('Cookie', b.cookie);
    const res = await request(t.server)
      .post('/api/v1/event-types')
      .set(asA())
      .send({
        title: 'Foreign',
        durationMinutes: 30,
        scheduleId: bSchedules.body.items[0].id,
      });
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual({ scheduleId: ['schedule not found'] });
  });

  it("isolates users: B gets 404 on A's event type", async () => {
    const list = await request(t.server).get('/api/v1/event-types').set(asA());
    const id = list.body.items[0].id as string;
    for (const req of [
      request(t.server).get(`/api/v1/event-types/${id}`),
      request(t.server).patch(`/api/v1/event-types/${id}`).send({ title: 'x' }),
      request(t.server).delete(`/api/v1/event-types/${id}`),
    ]) {
      const res = await req.set('Cookie', b.cookie);
      expect(res.status).toBe(404);
      expect(res.body.error).toBe('not_found');
    }
    const listB = await request(t.server)
      .get('/api/v1/event-types')
      .set('Cookie', b.cookie);
    expect(listB.body.items.map((i: { id: string }) => i.id)).not.toContain(id);
    const still = await request(t.server)
      .get(`/api/v1/event-types/${id}`)
      .set(asA());
    expect(still.body.title).toBe('30 Minute Meeting');
  });

  it('follows a username change in bookingUrl', async () => {
    await request(t.server)
      .patch('/api/v1/me')
      .set('Cookie', b.cookie)
      .send({ username: 'robert' });
    const res = await request(t.server)
      .get('/api/v1/event-types')
      .set('Cookie', b.cookie);
    expect(res.body.items[0].bookingUrl).toBe(`${TEST_WEB_URL}/robert/30min`);
  });
});
