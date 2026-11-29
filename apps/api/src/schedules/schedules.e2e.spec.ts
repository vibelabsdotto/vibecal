import request from 'supertest';
import { eq } from 'drizzle-orm';
import { eventTypes, scheduleRules } from '../database/schema';
import {
  createTestApp,
  signUpUser,
  type TestApp,
  type TestUser,
} from '../testing/test-app';
import { SchedulesService } from './schedules.service';

interface ScheduleBody {
  id: string;
  isDefault: boolean;
  name: string;
}

describe('schedules (e2e)', () => {
  let t: TestApp;
  let a: TestUser;
  let b: TestUser;

  beforeAll(async () => {
    t = await createTestApp();
    a = await signUpUser(t, {
      email: 'alice@example.com',
      timeZone: 'Europe/Berlin',
    });
    b = await signUpUser(t, { email: 'bob@example.com' });
  });

  afterAll(async () => {
    await t.close();
  });

  const list = async (user: TestUser): Promise<ScheduleBody[]> =>
    (
      await request(t.server)
        .get('/api/v1/schedules')
        .set('Cookie', user.cookie)
    ).body.items as ScheduleBody[];

  const defaultOf = async (user: TestUser): Promise<ScheduleBody> =>
    (await list(user)).find((s) => s.isDefault)!;

  it('lists the default schedule with the Schedule shape', async () => {
    const res = await request(t.server)
      .get('/api/v1/schedules')
      .set('Cookie', a.cookie);
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([
      {
        id: expect.any(String),
        name: 'Working hours',
        timeZone: 'Europe/Berlin',
        isDefault: true,
        rules: [1, 2, 3, 4, 5].map((weekday) => ({
          weekday,
          start: '09:00',
          end: '17:00',
        })),
        overrides: [],
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      },
    ]);
  });

  it('creates a non-default schedule with rules and overrides', async () => {
    const res = await request(t.server)
      .post('/api/v1/schedules')
      .set('Cookie', a.cookie)
      .send({
        name: 'Evenings',
        timeZone: 'America/New_York',
        rules: [
          { weekday: 6, start: '18:00', end: '24:00' },
          { weekday: 0, start: '10:00', end: '12:00' },
          { weekday: 0, start: '13:00', end: '15:30' },
        ],
        overrides: [
          { date: '2026-12-31', start: '19:00', end: '21:00' },
          { date: '2026-12-24', start: null, end: null },
        ],
      });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      name: 'Evenings',
      timeZone: 'America/New_York',
      isDefault: false,
      rules: [
        { weekday: 0, start: '10:00', end: '12:00' },
        { weekday: 0, start: '13:00', end: '15:30' },
        { weekday: 6, start: '18:00', end: '24:00' },
      ],
      overrides: [
        { date: '2026-12-24', start: null, end: null },
        { date: '2026-12-31', start: '19:00', end: '21:00' },
      ],
    });
    const got = await request(t.server)
      .get(`/api/v1/schedules/${res.body.id}`)
      .set('Cookie', a.cookie);
    expect(got.body).toEqual(res.body);
  });

  it('validates formats, ranges and cross-field rules', async () => {
    const format = await request(t.server)
      .post('/api/v1/schedules')
      .set('Cookie', a.cookie)
      .send({
        name: '',
        timeZone: 'Berlin',
        rules: [
          { weekday: 7, start: '9:00', end: '25:00' },
          { weekday: 1, start: '24:00', end: '24:00' },
        ],
        overrides: [{ date: '2026-02-30', start: '10:00', end: '11:00' }],
      });
    expect(format.status).toBe(400);
    expect(Object.keys(format.body.details).sort()).toEqual([
      'name',
      'overrides.0.date',
      'rules.0.end',
      'rules.0.start',
      'rules.0.weekday',
      'rules.1.start',
      'timeZone',
    ]);

    const semantic = await request(t.server)
      .post('/api/v1/schedules')
      .set('Cookie', a.cookie)
      .send({
        name: 'Bad',
        timeZone: 'Europe/Berlin',
        rules: [
          { weekday: 1, start: '09:00', end: '12:00' },
          { weekday: 1, start: '11:00', end: '13:00' },
          { weekday: 2, start: '15:00', end: '14:00' },
        ],
        overrides: [
          { date: '2026-12-24', start: null, end: null },
          { date: '2026-12-24', start: '10:00', end: '11:00' },
        ],
      });
    expect(semantic.status).toBe(400);
    expect(semantic.body.details).toEqual({
      'rules.1': ['interval overlaps another interval on the same weekday'],
      'rules.2.end': ['end must be after start'],
      'overrides.0': [
        'a date is either unavailable (one row) or has hours, not both',
      ],
      'overrides.1': [
        'a date is either unavailable (one row) or has hours, not both',
      ],
    });
    expect(await list(a)).toHaveLength(2);
  });

  it('PUT replaces everything in one go and requires every field', async () => {
    const evenings = (await list(a)).find((s) => s.name === 'Evenings')!;
    const missing = await request(t.server)
      .put(`/api/v1/schedules/${evenings.id}`)
      .set('Cookie', a.cookie)
      .send({ name: 'Only name' });
    expect(missing.status).toBe(400);
    expect(Object.keys(missing.body.details).sort()).toEqual([
      'isDefault',
      'overrides',
      'rules',
      'timeZone',
    ]);

    const replaced = await request(t.server)
      .put(`/api/v1/schedules/${evenings.id}`)
      .set('Cookie', a.cookie)
      .send({
        name: 'Late evenings',
        timeZone: 'Asia/Tokyo',
        isDefault: false,
        rules: [{ weekday: 3, start: '20:00', end: '23:00' }],
        overrides: [],
      });
    expect(replaced.status).toBe(200);
    expect(replaced.body).toMatchObject({
      id: evenings.id,
      name: 'Late evenings',
      timeZone: 'Asia/Tokyo',
      isDefault: false,
      rules: [{ weekday: 3, start: '20:00', end: '23:00' }],
      overrides: [],
    });
    const stored = t.database.db
      .select()
      .from(scheduleRules)
      .where(eq(scheduleRules.scheduleId, evenings.id))
      .all();
    expect(stored).toHaveLength(1);
  });

  it('a failing PUT leaves the schedule untouched', async () => {
    const evenings = (await list(a)).find((s) => s.name === 'Late evenings')!;
    const res = await request(t.server)
      .put(`/api/v1/schedules/${evenings.id}`)
      .set('Cookie', a.cookie)
      .send({
        name: 'Broken',
        timeZone: 'Asia/Tokyo',
        isDefault: false,
        rules: [
          { weekday: 3, start: '10:00', end: '12:00' },
          { weekday: 3, start: '10:30', end: '11:00' },
        ],
        overrides: [],
      });
    expect(res.status).toBe(400);
    const after = await request(t.server)
      .get(`/api/v1/schedules/${evenings.id}`)
      .set('Cookie', a.cookie);
    expect(after.body.name).toBe('Late evenings');
    expect(after.body.rules).toEqual([
      { weekday: 3, start: '20:00', end: '23:00' },
    ]);
  });

  it('keeps exactly one default: isDefault on create and PUT moves it', async () => {
    const original = await defaultOf(a);
    const created = await request(t.server)
      .post('/api/v1/schedules')
      .set('Cookie', a.cookie)
      .send({
        name: 'New default',
        timeZone: 'Europe/Berlin',
        isDefault: true,
      });
    expect(created.status).toBe(201);
    expect(created.body.isDefault).toBe(true);
    let schedules = await list(a);
    expect(schedules.filter((s) => s.isDefault).map((s) => s.id)).toEqual([
      created.body.id,
    ]);

    const back = await request(t.server)
      .put(`/api/v1/schedules/${original.id}`)
      .set('Cookie', a.cookie)
      .send({
        name: original.name,
        timeZone: 'Europe/Berlin',
        isDefault: true,
        rules: [{ weekday: 1, start: '09:00', end: '17:00' }],
        overrides: [],
      });
    expect(back.status).toBe(200);
    schedules = await list(a);
    expect(schedules.filter((s) => s.isDefault).map((s) => s.id)).toEqual([
      original.id,
    ]);
  });

  it('unsetting the default via PUT is a 409', async () => {
    const current = await defaultOf(a);
    const res = await request(t.server)
      .put(`/api/v1/schedules/${current.id}`)
      .set('Cookie', a.cookie)
      .send({
        name: current.name,
        timeZone: 'Europe/Berlin',
        isDefault: false,
        rules: [],
        overrides: [],
      });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('conflict');
    expect((await defaultOf(a)).id).toBe(current.id);
  });

  it('deleting the default or the last schedule is a 409', async () => {
    const current = await defaultOf(a);
    const res = await request(t.server)
      .delete(`/api/v1/schedules/${current.id}`)
      .set('Cookie', a.cookie);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('conflict');

    const [only] = await list(b);
    const last = await request(t.server)
      .delete(`/api/v1/schedules/${only.id}`)
      .set('Cookie', b.cookie);
    expect(last.status).toBe(409);
  });

  it('deleting a schedule sets referencing event types back to the default (NULL)', async () => {
    const extra = (await list(a)).find((s) => !s.isDefault)!;
    const eventType = await request(t.server)
      .post('/api/v1/event-types')
      .set('Cookie', a.cookie)
      .send({ title: 'Uses extra', durationMinutes: 30, scheduleId: extra.id });
    expect(eventType.body.scheduleId).toBe(extra.id);

    const res = await request(t.server)
      .delete(`/api/v1/schedules/${extra.id}`)
      .set('Cookie', a.cookie);
    expect(res.status).toBe(204);
    const gone = await request(t.server)
      .get(`/api/v1/schedules/${extra.id}`)
      .set('Cookie', a.cookie);
    expect(gone.status).toBe(404);

    const row = t.database.db
      .select()
      .from(eventTypes)
      .where(eq(eventTypes.id, eventType.body.id))
      .get();
    expect(row?.scheduleId).toBeNull();
  });

  it("isolates users: B gets 404 on A's schedule", async () => {
    const schedule = await defaultOf(a);
    const body = {
      name: 'x',
      timeZone: 'Europe/Berlin',
      isDefault: true,
      rules: [],
      overrides: [],
    };
    for (const req of [
      request(t.server).get(`/api/v1/schedules/${schedule.id}`),
      request(t.server).put(`/api/v1/schedules/${schedule.id}`).send(body),
      request(t.server).delete(`/api/v1/schedules/${schedule.id}`),
    ]) {
      const res = await req.set('Cookie', b.cookie);
      expect(res.status).toBe(404);
      expect(res.body.error).toBe('not_found');
    }
    expect((await list(b)).map((s) => s.id)).not.toContain(schedule.id);
    expect((await defaultOf(a)).id).toBe(schedule.id);
  });

  describe('SchedulesService.getEffectiveSchedule', () => {
    it('resolves the given schedule, falls back to the default and filters overrides by range', async () => {
      const service = t.app.get(SchedulesService);
      const created = await request(t.server)
        .post('/api/v1/schedules')
        .set('Cookie', a.cookie)
        .send({
          name: 'Effective',
          timeZone: 'America/Chicago',
          rules: [
            { weekday: 2, start: '13:00', end: '17:00' },
            { weekday: 2, start: '08:00', end: '12:00' },
          ],
          overrides: [
            { date: '2026-12-01', start: null, end: null },
            { date: '2027-01-15', start: '10:00', end: '11:00' },
          ],
        });
      const id = created.body.id as string;

      expect(service.getEffectiveSchedule(a.id, id)).toEqual({
        id,
        timeZone: 'America/Chicago',
        rules: [
          { weekday: 2, startMinute: 480, endMinute: 720 },
          { weekday: 2, startMinute: 780, endMinute: 1020 },
        ],
        overrides: [
          { date: '2026-12-01', startMinute: null, endMinute: null },
          { date: '2027-01-15', startMinute: 600, endMinute: 660 },
        ],
      });
      expect(
        service.getEffectiveSchedule(a.id, id, {
          from: '2027-01-01',
          to: '2027-01-31',
        })?.overrides,
      ).toEqual([{ date: '2027-01-15', startMinute: 600, endMinute: 660 }]);

      const fallback = service.getEffectiveSchedule(a.id, null);
      expect(fallback?.id).toBe((await defaultOf(a)).id);
      expect(service.getEffectiveSchedule(b.id, id)?.id).toBe(
        (await defaultOf(b)).id,
      );
    });
  });
});
