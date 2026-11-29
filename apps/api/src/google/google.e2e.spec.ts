import { eq } from 'drizzle-orm';
import request from 'supertest';
import { googleConnections } from '../database/schema';
import {
  createTestApp,
  signUpUser,
  type TestApp,
  type TestUser,
} from '../testing/test-app';
import { FAKE_GOOGLE_EMAIL, FakeGoogleClient } from './fake-google-client';
import { connectGoogle, connectPath, fakeGoogle } from './google.testing';

async function connect(t: TestApp, host: TestUser): Promise<void> {
  expect(await connectGoogle(t, host)).toBe(
    `${t.config.webUrl}/settings?google=connected`,
  );
}

describe('Google connection (e2e, fake Google)', () => {
  let t: TestApp;
  let fake: FakeGoogleClient;
  let host: TestUser;

  beforeAll(async () => {
    t = await createTestApp({ env: { GOOGLE_MODE: 'fake' } });
    fake = fakeGoogle(t);
    host = await signUpUser(t);
  });

  afterAll(async () => {
    await t.close();
  });

  it('uses the in-memory client in fake mode', () => {
    expect(fake).toBeInstanceOf(FakeGoogleClient);
  });

  it('reports a disconnected status first', async () => {
    const res = await request(t.server)
      .get('/api/v1/google')
      .set('Cookie', host.cookie);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      connected: false,
      status: null,
      email: null,
      targetCalendarId: null,
      calendars: [],
    });
  });

  it('requires authentication for status and connect', async () => {
    expect((await request(t.server).get('/api/v1/google')).status).toBe(401);
    expect(
      (await request(t.server).post('/api/v1/google/connect')).status,
    ).toBe(401);
  });

  it('rejects a tampered state, a foreign session and a denied consent', async () => {
    const path = await connectPath(t, host);
    const tampered = path.replace(
      /state=([^&]+)/,
      (_m, s: string) => `state=x${s}`,
    );
    const bad = await request(t.server).get(tampered);
    expect(bad.status).toBe(302);
    expect(bad.headers.location).toBe(
      `${t.config.webUrl}/settings?google=error&reason=invalid_state`,
    );

    const other = await signUpUser(t);
    const foreign = await request(t.server)
      .get(path)
      .set('Cookie', other.cookie);
    expect(foreign.headers.location).toContain('reason=session_mismatch');

    const state = new URL(`http://x${path}`).searchParams.get('state')!;
    const denied = await request(t.server)
      .get('/api/v1/google/callback')
      .query({ error: 'access_denied', state })
      .set('Cookie', host.cookie);
    expect(denied.headers.location).toContain('reason=access_denied');

    const status = await request(t.server)
      .get('/api/v1/google')
      .set('Cookie', host.cookie);
    expect(status.body.connected).toBe(false);
  });

  it('connects through the callback and syncs calendars (primary checks conflicts)', async () => {
    await connect(t, host);
    const res = await request(t.server)
      .get('/api/v1/google')
      .set('Cookie', host.cookie);
    expect(res.body).toEqual({
      connected: true,
      status: 'active',
      email: FAKE_GOOGLE_EMAIL,
      targetCalendarId: FAKE_GOOGLE_EMAIL,
      calendars: [
        {
          id: FAKE_GOOGLE_EMAIL,
          summary: FAKE_GOOGLE_EMAIL,
          primary: true,
          accessRole: 'owner',
          checkConflicts: true,
        },
        {
          id: 'en.german#holiday@group.v.calendar.google.com',
          summary: 'Holidays',
          primary: false,
          accessRole: 'reader',
          checkConflicts: false,
        },
        {
          id: 'team@group.calendar.google.com',
          summary: 'Team',
          primary: false,
          accessRole: 'writer',
          checkConflicts: false,
        },
      ],
    });
    const me = await request(t.server)
      .get('/api/v1/me')
      .set('Cookie', host.cookie);
    expect(me.body.googleConnected).toBe(true);

    const row = t.database.db
      .select()
      .from(googleConnections)
      .where(eq(googleConnections.userId, host.id))
      .get()!;
    expect(row.accessTokenEnc).toMatch(/^v1:/);
    expect(row.refreshTokenEnc).toMatch(/^v1:/);
    expect(row.refreshTokenEnc).not.toContain('fake-refresh');
  });

  it('rejects a callback without a session, so a connect link cannot be planted on someone else', async () => {
    const other = await signUpUser(t);
    const res = await request(t.server).get(await connectPath(t, other));
    expect(res.headers.location).toBe(
      `${t.config.webUrl}/settings?google=error&reason=sign_in_required`,
    );
    const status = await request(t.server)
      .get('/api/v1/google')
      .set('Cookie', other.cookie);
    expect(status.body.connected).toBe(false);
  });

  it('updates the target and the conflict calendars', async () => {
    const reader = await request(t.server)
      .patch('/api/v1/google')
      .set('Cookie', host.cookie)
      .send({
        targetCalendarId: 'en.german#holiday@group.v.calendar.google.com',
      });
    expect(reader.status).toBe(400);
    expect(reader.body.details.targetCalendarId).toBeDefined();

    const unknown = await request(t.server)
      .patch('/api/v1/google')
      .set('Cookie', host.cookie)
      .send({ conflictCalendarIds: ['nope'] });
    expect(unknown.status).toBe(400);

    const ok = await request(t.server)
      .patch('/api/v1/google')
      .set('Cookie', host.cookie)
      .send({
        targetCalendarId: 'team@group.calendar.google.com',
        conflictCalendarIds: [
          FAKE_GOOGLE_EMAIL,
          'team@group.calendar.google.com',
        ],
      });
    expect(ok.status).toBe(200);
    expect(ok.body.targetCalendarId).toBe('team@group.calendar.google.com');
    expect(
      (ok.body.calendars as { id: string; checkConflicts: boolean }[])
        .filter((c) => c.checkConflicts)
        .map((c) => c.id)
        .sort(),
    ).toEqual([FAKE_GOOGLE_EMAIL, 'team@group.calendar.google.com']);
  });

  it('sync keeps settings, adds new calendars unflagged and drops removed ones', async () => {
    fake.calendars = [
      ...fake.calendars.filter((c) => c.summary !== 'Holidays'),
      {
        id: 'new@group.calendar.google.com',
        summary: 'New',
        primary: false,
        accessRole: 'owner',
      },
    ];
    const res = await request(t.server)
      .post('/api/v1/google/sync-calendars')
      .set('Cookie', host.cookie);
    expect(res.status).toBe(200);
    const calendars = res.body.calendars as {
      id: string;
      checkConflicts: boolean;
    }[];
    expect(calendars.map((c) => c.id).sort()).toEqual([
      FAKE_GOOGLE_EMAIL,
      'new@group.calendar.google.com',
      'team@group.calendar.google.com',
    ]);
    expect(
      calendars.find((c) => c.id === 'new@group.calendar.google.com')
        ?.checkConflicts,
    ).toBe(false);
    expect(res.body.targetCalendarId).toBe('team@group.calendar.google.com');
  });

  it('marks the connection invalid on invalid_grant', async () => {
    const victim = await signUpUser(t);
    await connect(t, victim);
    t.database.db
      .update(googleConnections)
      .set({ expiresAt: new Date(Date.now() + 30_000).toISOString() })
      .where(eq(googleConnections.userId, victim.id))
      .run();
    fake.invalidGrant = true;
    try {
      const res = await request(t.server)
        .post('/api/v1/google/sync-calendars')
        .set('Cookie', victim.cookie);
      expect(res.status).toBe(409);
      expect(res.body.error).toBe('calendar_not_connected');
    } finally {
      fake.invalidGrant = false;
    }
    const status = await request(t.server)
      .get('/api/v1/google')
      .set('Cookie', victim.cookie);
    expect(status.body).toMatchObject({ connected: true, status: 'invalid' });

    await connect(t, victim);
    const reconnected = await request(t.server)
      .get('/api/v1/google')
      .set('Cookie', victim.cookie);
    expect(reconnected.body.status).toBe('active');
  });

  it('refreshes an expiring access token', async () => {
    const before = t.database.db
      .update(googleConnections)
      .set({ expiresAt: new Date(Date.now() + 10_000).toISOString() })
      .where(eq(googleConnections.userId, host.id))
      .returning()
      .get()!;
    const res = await request(t.server)
      .post('/api/v1/google/sync-calendars')
      .set('Cookie', host.cookie);
    expect(res.status).toBe(200);
    const after = t.database.db
      .select()
      .from(googleConnections)
      .where(eq(googleConnections.userId, host.id))
      .get()!;
    expect(after.accessTokenEnc).not.toBe(before.accessTokenEnc);
    expect(after.refreshTokenEnc).toBe(before.refreshTokenEnc);
    expect(Date.parse(after.expiresAt)).toBeGreaterThan(Date.now() + 3000_000);
  });

  it('answers 503 calendar_unavailable when Google is down', async () => {
    fake.failure = new Error('down');
    try {
      const res = await request(t.server)
        .post('/api/v1/google/sync-calendars')
        .set('Cookie', host.cookie);
      expect(res.status).toBe(503);
      expect(res.body.error).toBe('calendar_unavailable');
    } finally {
      fake.failure = null;
    }
  });

  it('disconnects: revokes the refresh token and deletes the connection', async () => {
    const res = await request(t.server)
      .delete('/api/v1/google')
      .set('Cookie', host.cookie);
    expect(res.status).toBe(204);
    expect(
      fake.revokedTokens.some((token) => token.startsWith('fake-refresh-')),
    ).toBe(true);
    const status = await request(t.server)
      .get('/api/v1/google')
      .set('Cookie', host.cookie);
    expect(status.body.connected).toBe(false);
    const again = await request(t.server)
      .delete('/api/v1/google')
      .set('Cookie', host.cookie);
    expect(again.status).toBe(204);
  });
});

describe('Google connection without OAuth credentials (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t.close();
  });

  it('connect answers 503 and the callback redirects with an error', async () => {
    const host = await signUpUser(t);
    const res = await request(t.server)
      .post('/api/v1/google/connect')
      .set('Cookie', host.cookie);
    expect(res.status).toBe(503);
    expect(res.body.error).toBe('calendar_unavailable');
    const callback = await request(t.server).get(
      '/api/v1/google/callback?code=x&state=y',
    );
    expect(callback.status).toBe(302);
    expect(callback.headers.location).toContain('google=error');
  });
});
