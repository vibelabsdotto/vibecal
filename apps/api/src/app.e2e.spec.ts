import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import {
  apiTokens,
  eventTypes,
  scheduleRules,
  schedules,
  user,
} from './database/schema';
import {
  createTestApp,
  createTestToken,
  signUpUser,
  type TestApp,
} from './testing/test-app';

describe('foundation (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t.close();
  });

  it('GET /api/health is public', async () => {
    const res = await request(t.server).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, db: true });
  });

  it('authenticated routes answer 401 in the contract error shape', async () => {
    const res = await request(t.server).get('/api/v1/me');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      error: 'unauthorized',
      message: expect.any(String),
    });
  });

  it('unknown routes answer 404 not_found', async () => {
    const res = await request(t.server).get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('not_found');
  });

  it('sign-up creates username, default schedule and event type; session and token authenticate', async () => {
    const host = await signUpUser(t, {
      email: 'Max.Mustermann@example.com',
      timeZone: 'America/New_York',
    });
    expect(host.username).toBe('max-mustermann');
    expect(host.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(host.cookie).toContain('vibecal.session_token=');

    const row = t.database.db
      .select()
      .from(user)
      .where(eq(user.id, host.id))
      .get();
    expect(row?.timeZone).toBe('America/New_York');

    const schedule = t.database.db
      .select()
      .from(schedules)
      .where(and(eq(schedules.userId, host.id), eq(schedules.isDefault, true)))
      .get();
    expect(schedule).toMatchObject({
      name: 'Working hours',
      timeZone: 'America/New_York',
    });
    const rules = t.database.db
      .select()
      .from(scheduleRules)
      .where(eq(scheduleRules.scheduleId, schedule!.id))
      .all();
    expect(rules.map((r) => r.weekday).sort()).toEqual([1, 2, 3, 4, 5]);
    expect(
      rules.every((r) => r.startMinute === 540 && r.endMinute === 1020),
    ).toBe(true);

    const types = t.database.db
      .select()
      .from(eventTypes)
      .where(eq(eventTypes.userId, host.id))
      .all();
    expect(types).toHaveLength(1);
    expect(types[0]).toMatchObject({
      slug: '30min',
      title: '30 Minute Meeting',
      durationMinutes: 30,
    });

    const viaSession = await request(t.server)
      .get('/api/v1/me')
      .set('Cookie', host.cookie);
    expect(viaSession.status).toBe(200);
    expect(viaSession.body).toEqual({
      id: host.id,
      name: 'Test Host',
      email: 'max.mustermann@example.com',
      username: 'max-mustermann',
      role: 'admin',
      timeZone: 'America/New_York',
      locale: 'de',
      timeFormat: 24,
      weekStart: 1,
      googleConnected: false,
    });

    const token = createTestToken(t, host.id);
    const viaToken = await request(t.server)
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${token}`);
    expect(viaToken.status).toBe(200);
    expect(viaToken.body.id).toBe(host.id);
    const stored = t.database.db
      .select()
      .from(apiTokens)
      .where(eq(apiTokens.userId, host.id))
      .get();
    expect(stored?.lastUsedAt).not.toBeNull();

    const badToken = await request(t.server)
      .get('/api/v1/me')
      .set('Authorization', `Bearer vcal_${'0'.repeat(48)}`);
    expect(badToken.status).toBe(401);
  });

  it('a second sign-up with a colliding local part gets a suffixed username', async () => {
    const second = await signUpUser(t, {
      email: 'max.mustermann@other.example',
    });
    expect(second.username).toBe('max-mustermann-2');
  });

  it('reserved local parts never become usernames', async () => {
    const admin = await signUpUser(t, { email: 'admin@example.com' });
    expect(admin.username).toBe('admin-2');
  });
});

describe('sign-up gate (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp({ env: { AUTH_DISABLE_SIGNUP: 'true' } });
  });

  afterAll(async () => {
    await t.close();
  });

  it('allows the first user and blocks later sign-ups when AUTH_DISABLE_SIGNUP=true', async () => {
    await signUpUser(t, { email: 'first@example.com' });
    const res = await request(t.server)
      .post('/api/auth/sign-up/email')
      .set('Origin', t.config.webUrl)
      .send({
        name: 'Second',
        email: 'second@example.com',
        password: 'correct-horse-battery',
      });
    expect(res.status).toBe(403);
  });
});
