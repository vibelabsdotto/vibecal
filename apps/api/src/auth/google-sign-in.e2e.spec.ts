import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { account, eventTypes, schedules, user } from '../database/schema';
import {
  createTestApp,
  createTestToken,
  signUpUser,
  type TestApp,
  type TestUser,
} from '../testing/test-app';

const GOOGLE_ENV = {
  AUTH_DISABLE_SIGNUP: 'true',
  GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'test-secret',
};

interface GoogleIdentity {
  sub: string;
  email: string;
  name?: string;
}

/** Unsigned id token: Better Auth's Google provider decodes it from the token response. */
function idToken(identity: GoogleIdentity): string {
  const part = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  return [
    part({ alg: 'RS256', kid: 'test' }),
    part({
      iss: 'https://accounts.google.com',
      aud: GOOGLE_ENV.GOOGLE_CLIENT_ID,
      sub: identity.sub,
      email: identity.email,
      email_verified: true,
      name: identity.name ?? 'Google Person',
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
    'signature',
  ].join('.');
}

function cookiesOf(res: request.Response): string[] {
  return ((res.headers['set-cookie'] as unknown as string[] | undefined) ?? [])
    .map((c) => c.split(';')[0])
    .filter((c) => !c.endsWith('='));
}

describe('Google sign-in (e2e, Google token endpoint mocked)', () => {
  let t: TestApp;
  let nextIdentity: GoogleIdentity;
  const realFetch = globalThis.fetch;
  const tokenRequests: string[] = [];

  beforeAll(async () => {
    jest.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.startsWith('https://oauth2.googleapis.com/token')) {
        const body = init?.body;
        tokenRequests.push(
          body instanceof URLSearchParams || typeof body === 'string'
            ? body.toString()
            : '',
        );
        return Promise.resolve(
          Response.json({
            access_token: 'google-access-token',
            expires_in: 3599,
            token_type: 'Bearer',
            scope: 'openid email profile',
            id_token: idToken(nextIdentity),
          }),
        );
      }
      return realFetch(input, init);
    });
    t = await createTestApp({ env: GOOGLE_ENV });
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await t.close();
  });

  /** Runs `/sign-in/social` (or `/link-social`) and the callback; returns the callback response. */
  async function googleRoundTrip(
    identity: GoogleIdentity,
    options: { link?: TestUser } = {},
  ): Promise<{ res: request.Response; cookie: string }> {
    nextIdentity = identity;
    const start = await request(t.server)
      .post(options.link ? '/api/auth/link-social' : '/api/auth/sign-in/social')
      .set('Origin', t.config.webUrl)
      .set('Cookie', options.link?.cookie ?? '')
      .send({
        provider: 'google',
        callbackURL: options.link ? '/settings' : '/bookings',
        errorCallbackURL: options.link ? '/settings' : '/sign-in',
      });
    expect(start.status).toBe(200);
    const authorize = new URL((start.body as { url: string }).url);
    expect(authorize.origin).toBe('https://accounts.google.com');
    expect(authorize.searchParams.get('redirect_uri')).toBe(
      `${t.config.webUrl}/api/auth/callback/google`,
    );
    expect(authorize.searchParams.get('scope')?.split(' ').sort()).toEqual([
      'email',
      'openid',
      'profile',
    ]);
    const stateCookies = cookiesOf(start);
    const cookieHeader = [
      ...(options.link ? [options.link.cookie] : []),
      ...stateCookies,
    ].join('; ');
    const res = await request(t.server)
      .get('/api/auth/callback/google')
      .query({ code: 'auth-code', state: authorize.searchParams.get('state') })
      .set('Cookie', cookieHeader);
    return { res, cookie: cookiesOf(res).join('; ') };
  }

  const userByEmail = (email: string) =>
    t.database.db.select().from(user).where(eq(user.email, email)).get();

  const googleAccount = (userId: string) =>
    t.database.db
      .select()
      .from(account)
      .where(and(eq(account.userId, userId), eq(account.providerId, 'google')))
      .get();

  it('exposes Google sign-in on the public instance endpoint', async () => {
    const res = await request(t.server).get('/api/v1/public/instance');
    expect(res.body).toEqual({ googleSignIn: true, signupOpen: true });
  });

  it('lets the first user of an empty instance register with Google and makes them admin', async () => {
    const { res, cookie } = await googleRoundTrip({
      sub: 'google-sub-owner',
      email: 'Owner@Example.com',
      name: 'Owner Person',
    });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/bookings');
    expect(tokenRequests.at(-1)).toContain('code=auth-code');

    const owner = userByEmail('owner@example.com');
    expect(owner).toMatchObject({
      role: 'admin',
      username: 'owner',
      name: 'Owner Person',
    });
    expect(
      t.database.db
        .select()
        .from(schedules)
        .where(eq(schedules.userId, owner!.id))
        .all(),
    ).toHaveLength(1);
    expect(
      t.database.db
        .select()
        .from(eventTypes)
        .where(eq(eventTypes.userId, owner!.id))
        .all(),
    ).toHaveLength(1);
    const stored = googleAccount(owner!.id);
    expect(stored?.accessToken).not.toBe('google-access-token');

    const me = await request(t.server).get('/api/v1/me').set('Cookie', cookie);
    expect(me.body).toMatchObject({ role: 'admin', googleConnected: false });
    const methods = await request(t.server)
      .get('/api/v1/me/sign-in-methods')
      .set('Cookie', cookie);
    expect(methods.body).toEqual({
      password: false,
      google: { available: true, linked: true, email: 'Owner@Example.com' },
    });
    const unlink = await request(t.server)
      .delete('/api/v1/me/sign-in-methods/google')
      .set('Cookie', cookie);
    expect(unlink.status).toBe(409);
  });

  it('redirects an unknown Google email to /sign-in?error=SIGNUP_DISABLED while sign-up is closed', async () => {
    const { res } = await googleRoundTrip({
      sub: 'google-sub-stranger',
      email: 'stranger@example.com',
    });
    expect(res.status).toBe(302);
    const location = new URL(String(res.headers.location), t.config.webUrl);
    expect(location.pathname).toBe('/sign-in');
    expect(location.searchParams.get('error')).toBe('SIGNUP_DISABLED');
    expect(userByEmail('stranger@example.com')).toBeUndefined();
  });

  it('links Google automatically to an admin-created account with the same email', async () => {
    const ownerToken = createTestToken(t, userByEmail('owner@example.com')!.id);
    const created = await request(t.server)
      .post('/api/v1/admin/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Invited', email: 'invited@example.com' });
    expect(created.status).toBe(201);

    const { res, cookie } = await googleRoundTrip({
      sub: 'google-sub-invited',
      email: 'invited@example.com',
    });
    expect(res.headers.location).toBe('/bookings');
    const me = await request(t.server).get('/api/v1/me').set('Cookie', cookie);
    expect(me.body).toMatchObject({
      id: created.body.id,
      role: 'user',
      name: 'Invited',
    });
    expect(googleAccount(created.body.id as string)?.accountId).toBe(
      'google-sub-invited',
    );
  });

  it('never auto-links Google to a self-registered (unverified) account; its owner links it from Settings', async () => {
    const opened = await openSignUp();
    expect(opened).toBe(true);
    const host = await signUpUser(t, { email: 'host@example.com' });
    const { res } = await googleRoundTrip({
      sub: 'google-sub-host',
      email: 'host@example.com',
    });
    const refused = new URL(String(res.headers.location), t.config.webUrl);
    expect(refused.pathname).toBe('/sign-in');
    expect(refused.searchParams.get('error')).toBeTruthy();
    expect(googleAccount(host.id)).toBeUndefined();

    const linked = await googleRoundTrip(
      { sub: 'google-sub-host', email: 'host@example.com' },
      { link: host },
    );
    expect(linked.res.headers.location).toBe('/settings');
    expect(googleAccount(host.id)?.accountId).toBe('google-sub-host');

    const signedIn = await googleRoundTrip({
      sub: 'google-sub-host',
      email: 'host@example.com',
    });
    expect(signedIn.res.headers.location).toBe('/bookings');
    const me = await request(t.server)
      .get('/api/v1/me')
      .set('Cookie', signedIn.cookie);
    expect(me.body.id).toBe(host.id);

    const unlink = await request(t.server)
      .delete('/api/v1/me/sign-in-methods/google')
      .set('Cookie', host.cookie);
    expect(unlink.status).toBe(200);
    expect(unlink.body).toEqual({
      password: true,
      google: { available: true, linked: false, email: null },
    });
    expect(googleAccount(host.id)).toBeUndefined();
  });

  it('refuses an explicit link of a Google account with a different email', async () => {
    const other = await signUpUser(t, { email: 'other@example.com' });
    const { res } = await googleRoundTrip(
      { sub: 'google-sub-elsewhere', email: 'elsewhere@example.com' },
      { link: other },
    );
    const location = new URL(String(res.headers.location), t.config.webUrl);
    expect(location.pathname).toBe('/settings');
    expect(location.searchParams.get('error')).toBeTruthy();
    expect(googleAccount(other.id)).toBeUndefined();
  });

  it('creates a regular user from Google while sign-up is open', async () => {
    const { res } = await googleRoundTrip({
      sub: 'google-sub-newcomer',
      email: 'newcomer@example.com',
    });
    expect(res.headers.location).toBe('/bookings');
    expect(userByEmail('newcomer@example.com')?.role).toBe('user');
  });

  async function openSignUp(): Promise<boolean> {
    const token = createTestToken(t, userByEmail('owner@example.com')!.id);
    const res = await request(t.server)
      .patch('/api/v1/admin/settings')
      .set('Authorization', `Bearer ${token}`)
      .send({ signupOpen: true });
    return res.body.signupOpen === true;
  }
});
