import { eq } from 'drizzle-orm';
import request from 'supertest';
import { newBookingUid, newId, nowIso } from '../common/ids';
import {
  account,
  apiTokens,
  bookings,
  eventTypes,
  googleConnections,
  scheduleRules,
  schedules,
  session,
  user,
} from '../database/schema';
import { connectGoogle, fakeGoogle } from '../google/google.testing';
import {
  createTestApp,
  createTestToken,
  signUpUser,
  type TestApp,
  type TestUser,
} from '../testing/test-app';

const HOUR = 3_600_000;

describe('admin roles and user management (e2e)', () => {
  let t: TestApp;
  let admin: TestUser;
  let member: TestUser;
  let adminToken: string;
  let memberToken: string;

  beforeAll(async () => {
    t = await createTestApp({ env: { GOOGLE_MODE: 'fake' } });
    admin = await signUpUser(t, {
      email: 'owner@example.com',
      timeZone: 'America/New_York',
    });
    member = await signUpUser(t, { email: 'member@example.com' });
    adminToken = createTestToken(t, admin.id);
    memberToken = createTestToken(t, member.id);
  });

  afterAll(async () => {
    await t.close();
  });

  const asAdmin = () => ({
    get: (path: string) =>
      request(t.server).get(path).set('Cookie', admin.cookie),
    post: (path: string) =>
      request(t.server).post(path).set('Cookie', admin.cookie),
    patch: (path: string) =>
      request(t.server).patch(path).set('Cookie', admin.cookie),
    delete: (path: string) =>
      request(t.server).delete(path).set('Cookie', admin.cookie),
  });

  const emailSignUp = (email: string) =>
    request(t.server)
      .post('/api/auth/sign-up/email')
      .set('Origin', t.config.webUrl)
      .send({ name: 'Someone', email, password: 'correct-horse-battery' });

  it('makes the first user admin and later ones user; /me reports the role', async () => {
    const me = await request(t.server)
      .get('/api/v1/me')
      .set('Cookie', admin.cookie);
    expect(me.body.role).toBe('admin');
    const other = await request(t.server)
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(other.body.role).toBe('user');
  });

  it('answers 403 forbidden to non-admins on every admin route (session and token)', async () => {
    const routes: [string, string, object?][] = [
      ['get', '/api/v1/admin/users'],
      ['post', '/api/v1/admin/users', { name: 'X', email: 'x@example.com' }],
      ['patch', `/api/v1/admin/users/${admin.id}`, { role: 'user' }],
      ['delete', `/api/v1/admin/users/${admin.id}`],
      ['get', '/api/v1/admin/settings'],
      ['patch', '/api/v1/admin/settings', { signupOpen: false }],
    ];
    for (const [method, path, body] of routes) {
      for (const auth of [
        { Cookie: member.cookie },
        { Authorization: `Bearer ${memberToken}` },
      ]) {
        const req = (
          request(t.server) as unknown as Record<
            string,
            (p: string) => request.Test
          >
        )
          [method](path)
          .set(auth);
        const res = await (body ? req.send(body) : req);
        expect([path, res.status, res.body.error]).toEqual([
          path,
          403,
          'forbidden',
        ]);
      }
      const anonymous = await (
        request(t.server) as unknown as Record<
          string,
          (p: string) => request.Test
        >
      )[method](path);
      expect(anonymous.status).toBe(401);
    }
    const viaToken = await request(t.server)
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(viaToken.status).toBe(200);
  });

  it('lists users with sign-in, calendar and booking details', async () => {
    const now = nowIso();
    t.database.db
      .insert(bookings)
      .values({
        id: newId(),
        uid: newBookingUid(),
        userId: member.id,
        eventTypeId: null,
        title: 'Upcoming',
        startTime: new Date(Date.now() + HOUR).toISOString(),
        endTime: new Date(Date.now() + 2 * HOUR).toISOString(),
        attendeeName: 'Guest',
        attendeeEmail: 'guest@example.com',
        attendeeTimeZone: 'Europe/Berlin',
        createdAt: now,
        updatedAt: now,
      })
      .run();
    await connectGoogle(t, member);

    const res = await asAdmin().get('/api/v1/admin/users');
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([
      {
        id: admin.id,
        name: 'Test Host',
        email: 'owner@example.com',
        username: 'owner',
        role: 'admin',
        createdAt: expect.any(String),
        hasPassword: true,
        googleSignInLinked: false,
        calendarConnected: false,
        upcomingBookings: 0,
      },
      expect.objectContaining({
        id: member.id,
        role: 'user',
        hasPassword: true,
        calendarConnected: true,
        upcomingBookings: 1,
      }),
    ]);
  });

  it('closes and reopens registration; the public instance endpoint follows', async () => {
    expect(
      (await request(t.server).get('/api/v1/public/instance')).body,
    ).toEqual({ googleSignIn: false, signupOpen: true });

    const closed = await asAdmin()
      .patch('/api/v1/admin/settings')
      .send({ signupOpen: false });
    expect(closed.status).toBe(200);
    expect(closed.body).toEqual({ signupOpen: false });
    expect((await asAdmin().get('/api/v1/admin/settings')).body).toEqual({
      signupOpen: false,
    });
    expect(
      (await request(t.server).get('/api/v1/public/instance')).body.signupOpen,
    ).toBe(false);

    const refused = await emailSignUp('late@example.com');
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe('SIGNUP_DISABLED');
    expect(refused.body.message).toMatch(/closed/i);

    const invalid = await asAdmin()
      .patch('/api/v1/admin/settings')
      .send({ signupOpen: 'no' });
    expect(invalid.status).toBe(400);
  });

  it('creates users while sign-up is closed, with the same defaults as sign-up', async () => {
    const res = await asAdmin()
      .post('/api/v1/admin/users')
      .send({ name: ' New Person ', email: 'New.Person@Example.com' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      name: 'New Person',
      email: 'new.person@example.com',
      username: 'new-person',
      role: 'user',
      hasPassword: false,
      googleSignInLinked: false,
    });
    const id = res.body.id as string;
    const row = t.database.db.select().from(user).where(eq(user.id, id)).get();
    expect(row?.timeZone).toBe('America/New_York');
    const schedule = t.database.db
      .select()
      .from(schedules)
      .where(eq(schedules.userId, id))
      .get();
    expect(schedule).toMatchObject({
      name: 'Working hours',
      isDefault: true,
      timeZone: 'America/New_York',
    });
    expect(
      t.database.db
        .select()
        .from(scheduleRules)
        .where(eq(scheduleRules.scheduleId, schedule!.id))
        .all(),
    ).toHaveLength(5);
    expect(
      t.database.db
        .select({ slug: eventTypes.slug })
        .from(eventTypes)
        .where(eq(eventTypes.userId, id))
        .all(),
    ).toEqual([{ slug: '30min' }]);

    const duplicate = await asAdmin()
      .post('/api/v1/admin/users')
      .send({ name: 'Again', email: 'new.person@example.com' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toBe('conflict');

    const invalid = await asAdmin()
      .post('/api/v1/admin/users')
      .send({ name: '', email: 'nope', role: 'owner', password: 'short' });
    expect(invalid.status).toBe(400);
    expect(Object.keys(invalid.body.details).sort()).toEqual([
      'email',
      'name',
      'password',
      'role',
    ]);
  });

  it('creates an admin with a password who can sign in', async () => {
    const res = await request(t.server)
      .post('/api/v1/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Second Admin',
        email: 'second-admin@example.com',
        role: 'admin',
        password: 'another-secret-pass',
      });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ role: 'admin', hasPassword: true });
    const signIn = await request(t.server)
      .post('/api/auth/sign-in/email')
      .set('Origin', t.config.webUrl)
      .send({
        email: 'second-admin@example.com',
        password: 'another-secret-pass',
      });
    expect(signIn.status).toBe(200);
    expect(
      (
        await asAdmin().patch(`/api/v1/admin/users/${res.body.id}`).send({
          role: 'user',
        })
      ).body.role,
    ).toBe('user');
  });

  it('updates name and role and keeps at least one admin', async () => {
    const renamed = await asAdmin()
      .patch(`/api/v1/admin/users/${member.id}`)
      .send({ name: '  Renamed  ' });
    expect(renamed.status).toBe(200);
    expect(renamed.body).toMatchObject({ name: 'Renamed', role: 'user' });

    const lastAdmin = await asAdmin()
      .patch(`/api/v1/admin/users/${admin.id}`)
      .send({ role: 'user' });
    expect(lastAdmin.status).toBe(409);
    expect(lastAdmin.body.message).toMatch(/admin/);

    const missing = await asAdmin()
      .patch(`/api/v1/admin/users/${newId()}`)
      .send({ name: 'x' });
    expect(missing.status).toBe(404);

    const bad = await asAdmin()
      .patch(`/api/v1/admin/users/${member.id}`)
      .send({ role: 'root' });
    expect(bad.status).toBe(400);
  });

  it('refuses to delete the own account', async () => {
    const res = await asAdmin().delete(`/api/v1/admin/users/${admin.id}`);
    expect(res.status).toBe(409);
  });

  it('deletes a user with all their data and revokes their Google token', async () => {
    const fake = fakeGoogle(t);
    const revokedBefore = fake.revokedTokens.length;
    const res = await asAdmin().delete(`/api/v1/admin/users/${member.id}`);
    expect(res.status).toBe(204);
    expect(fake.revokedTokens.length).toBe(revokedBefore + 1);
    const db = t.database.db;
    for (const [table, column] of [
      [schedules, schedules.userId],
      [eventTypes, eventTypes.userId],
      [bookings, bookings.userId],
      [apiTokens, apiTokens.userId],
      [googleConnections, googleConnections.userId],
      [session, session.userId],
      [account, account.userId],
    ] as const) {
      expect(
        db.select().from(table).where(eq(column, member.id)).all(),
      ).toEqual([]);
    }
    const me = await request(t.server)
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(me.status).toBe(401);
    expect(
      (await asAdmin().delete(`/api/v1/admin/users/${member.id}`)).status,
    ).toBe(404);
  });

  it('a promoted admin can manage users, and the last-admin rule covers deletes', async () => {
    const created = await asAdmin().post('/api/v1/admin/users').send({
      name: 'Co Admin',
      email: 'co-admin@example.com',
      role: 'admin',
      password: 'co-admin-password',
    });
    const coAdmin = await request(t.server)
      .post('/api/auth/sign-in/email')
      .set('Origin', t.config.webUrl)
      .send({ email: 'co-admin@example.com', password: 'co-admin-password' });
    const cookie = (coAdmin.headers['set-cookie'] as unknown as string[])
      .map((c) => c.split(';')[0])
      .join('; ');
    const deleteOwner = await request(t.server)
      .delete(`/api/v1/admin/users/${admin.id}`)
      .set('Cookie', cookie);
    expect(deleteOwner.status).toBe(204);
    const demoteSelf = await request(t.server)
      .patch(`/api/v1/admin/users/${created.body.id}`)
      .set('Cookie', cookie)
      .send({ role: 'user' });
    expect(demoteSelf.status).toBe(409);
  });
});

describe('sign-up gate default from AUTH_DISABLE_SIGNUP (e2e)', () => {
  it('starts closed with AUTH_DISABLE_SIGNUP=true until an admin opens it', async () => {
    const t = await createTestApp({ env: { AUTH_DISABLE_SIGNUP: 'true' } });
    try {
      expect(
        (await request(t.server).get('/api/v1/public/instance')).body,
      ).toEqual({ googleSignIn: false, signupOpen: true });
      const first = await signUpUser(t, { email: 'first@example.com' });
      expect(
        (await request(t.server).get('/api/v1/public/instance')).body
          .signupOpen,
      ).toBe(false);
      await expect(
        signUpUser(t, { email: 'second@example.com' }),
      ).rejects.toThrow(/403/);
      const opened = await request(t.server)
        .patch('/api/v1/admin/settings')
        .set('Cookie', first.cookie)
        .send({ signupOpen: true });
      expect(opened.body).toEqual({ signupOpen: true });
      const second = await signUpUser(t, { email: 'second@example.com' });
      const me = await request(t.server)
        .get('/api/v1/me')
        .set('Cookie', second.cookie);
      expect(me.body.role).toBe('user');
    } finally {
      await t.close();
    }
  });
});
