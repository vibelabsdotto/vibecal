import { eq } from 'drizzle-orm';
import request from 'supertest';
import { newId, nowIso } from '../common/ids';
import { googleConnections } from '../database/schema';
import {
  createTestApp,
  signUpUser,
  type TestApp,
  type TestUser,
} from '../testing/test-app';

describe('PATCH /api/v1/me (e2e)', () => {
  let t: TestApp;
  let host: TestUser;
  let other: TestUser;

  beforeAll(async () => {
    t = await createTestApp();
    host = await signUpUser(t, { email: 'host@example.com' });
    other = await signUpUser(t, { email: 'taken@example.com' });
  });

  afterAll(async () => {
    await t.close();
  });

  const patch = (body: object, cookie = host.cookie) =>
    request(t.server).patch('/api/v1/me').set('Cookie', cookie).send(body);

  it('updates profile fields and returns the User shape', async () => {
    const res = await patch({
      name: '  Max Host ',
      username: 'Max-Host',
      timeZone: 'America/New_York',
      locale: 'en',
      timeFormat: 12,
      weekStart: 0,
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: host.id,
      name: 'Max Host',
      email: 'host@example.com',
      username: 'max-host',
      role: 'admin',
      timeZone: 'America/New_York',
      locale: 'en',
      timeFormat: 12,
      weekStart: 0,
      googleConnected: false,
    });
    const me = await request(t.server)
      .get('/api/v1/me')
      .set('Cookie', host.cookie);
    expect(me.body.username).toBe('max-host');
  });

  it('keeps fields that are not sent and accepts the own username', async () => {
    const res = await patch({ username: 'max-host' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: 'Max Host', locale: 'en' });
  });

  it('rejects invalid values with field details', async () => {
    const res = await patch({
      name: '',
      timeZone: 'Mars/Olympus',
      locale: 'fr',
      timeFormat: 13,
      weekStart: 3,
      email: 'x@example.com',
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('bad_request');
    expect(Object.keys(res.body.details).sort()).toEqual([
      'email',
      'locale',
      'name',
      'timeFormat',
      'timeZone',
      'weekStart',
    ]);
    const nullName = await patch({ name: null });
    expect(nullName.status).toBe(400);
    expect(nullName.body.details).toHaveProperty('name');
  });

  it('rejects malformed and reserved usernames with 400, taken ones with 409', async () => {
    const malformed = await patch({ username: 'a!' });
    expect(malformed.status).toBe(400);
    expect(malformed.body.details).toHaveProperty('username');

    const reserved = await patch({ username: 'settings' });
    expect(reserved.status).toBe(400);
    expect(reserved.body.details.username).toEqual(['username is reserved']);

    const taken = await patch({ username: other.username });
    expect(taken.status).toBe(409);
    expect(taken.body.error).toBe('conflict');
  });

  it('reports googleConnected only for an active connection', async () => {
    const now = nowIso();
    const values = {
      id: newId(),
      userId: other.id,
      googleEmail: 'g@example.com',
      accessTokenEnc: 'x',
      refreshTokenEnc: 'x',
      expiresAt: now,
      scope: 'x',
      status: 'invalid' as const,
      createdAt: now,
      updatedAt: now,
    };
    t.database.db.insert(googleConnections).values(values).run();
    const invalid = await patch({}, other.cookie);
    expect(invalid.body.googleConnected).toBe(false);

    t.database.db
      .update(googleConnections)
      .set({ status: 'active' })
      .where(eq(googleConnections.userId, other.id))
      .run();
    const active = await patch({}, other.cookie);
    expect(active.body.googleConnected).toBe(true);
  });

  it('requires authentication', async () => {
    const res = await request(t.server).patch('/api/v1/me').send({ name: 'x' });
    expect(res.status).toBe(401);
  });
});
