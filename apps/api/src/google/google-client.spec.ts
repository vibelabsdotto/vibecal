import {
  GOOGLE_AUTH_URL,
  GOOGLE_TOKEN_URL,
  GoogleApiError,
  GoogleInvalidGrantError,
  googleEventId,
  HttpGoogleClient,
  type FetchLike,
  type GoogleAuth,
} from './google-client';

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | undefined;
}

function mockFetch(responses: (Response | Error)[]) {
  const calls: Call[] = [];
  const fetch: FetchLike = (url, init = {}) => {
    calls.push({
      url,
      method: init.method ?? 'GET',
      headers: (init.headers ?? {}) as Record<string, string>,
      body: init.body as string | undefined,
    });
    const next = responses.shift();
    if (!next) throw new Error(`unexpected request ${url}`);
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  };
  return { fetch, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

function client(responses: (Response | Error)[], clock = { now: 0 }) {
  const mock = mockFetch(responses);
  const sleeps: number[] = [];
  const google = new HttpGoogleClient({
    clientId: 'client-id.apps.googleusercontent.com',
    clientSecret: 'client-secret',
    fetch: mock.fetch,
    now: () => clock.now,
    sleep: (ms) => {
      sleeps.push(ms);
      clock.now += ms;
      return Promise.resolve();
    },
  });
  return { google, calls: mock.calls, sleeps };
}

/** A GoogleAuth whose refresh hands out `ya29.fresh`. */
function refreshingAuth(deadline?: number) {
  const refreshes: string[] = [];
  const auth: GoogleAuth = {
    token: () => Promise.resolve('ya29.stale'),
    refresh: () => {
      refreshes.push('refresh');
      return Promise.resolve('ya29.fresh');
    },
    deadline,
  };
  return { auth, refreshes };
}

const EVENT_ID = googleEventId('uid123');

const eventInput = {
  id: EVENT_ID,
  summary: '30 Minute Meeting – Ada',
  description: 'Hi\n\nManage booking: http://localhost:3040/booking/uid123',
  start: new Date('2026-03-02T08:00:00Z'),
  end: new Date('2026-03-02T08:30:00Z'),
  timeZone: 'Europe/Berlin',
  attendee: { email: 'ada@example.com', name: 'Ada' },
  requestId: 'uid123',
};

const pending = {
  conferenceData: { createRequest: { status: { statusCode: 'pending' } } },
};

describe('HttpGoogleClient', () => {
  it('builds the consent URL with offline access and the contract scopes', () => {
    const { google } = client([]);
    const url = new URL(
      google.buildAuthUrl({
        state: 'signed.state',
        redirectUri: 'http://localhost:3040/api/v1/google/callback',
      }),
    );
    expect(`${url.origin}${url.pathname}`).toBe(GOOGLE_AUTH_URL);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'client-id.apps.googleusercontent.com',
      redirect_uri: 'http://localhost:3040/api/v1/google/callback',
      response_type: 'code',
      scope:
        'openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly',
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
      state: 'signed.state',
    });
  });

  it('refuses to build a URL without credentials', () => {
    const google = new HttpGoogleClient({ clientId: null, clientSecret: null });
    expect(() => google.buildAuthUrl({ state: 's', redirectUri: 'r' })).toThrow(
      GoogleApiError,
    );
  });

  it('exchanges the authorization code', async () => {
    const { google, calls } = client([
      json({
        access_token: 'ya29.access',
        refresh_token: '1//refresh',
        expires_in: 3599,
        scope: 'openid email',
        token_type: 'Bearer',
      }),
    ]);
    const before = Date.now();
    const tokens = await google.exchangeCode('auth-code', 'http://cb');
    expect(tokens.accessToken).toBe('ya29.access');
    expect(tokens.refreshToken).toBe('1//refresh');
    expect(tokens.scope).toBe('openid email');
    expect(tokens.expiresAt.getTime()).toBeGreaterThanOrEqual(
      before + 3599_000,
    );
    expect(calls[0].url).toBe(GOOGLE_TOKEN_URL);
    expect(calls[0].method).toBe('POST');
    expect(Object.fromEntries(new URLSearchParams(calls[0].body))).toEqual({
      grant_type: 'authorization_code',
      code: 'auth-code',
      redirect_uri: 'http://cb',
      client_id: 'client-id.apps.googleusercontent.com',
      client_secret: 'client-secret',
    });
  });

  it('refreshes the access token (Google omits the refresh token)', async () => {
    const { google, calls } = client([
      json({ access_token: 'ya29.new', expires_in: 3600, scope: 's' }),
    ]);
    const tokens = await google.refreshAccessToken('1//refresh');
    expect(tokens).toMatchObject({
      accessToken: 'ya29.new',
      refreshToken: null,
    });
    expect(
      Object.fromEntries(new URLSearchParams(calls[0].body)),
    ).toMatchObject({
      grant_type: 'refresh_token',
      refresh_token: '1//refresh',
    });
  });

  it('maps invalid_grant to GoogleInvalidGrantError', async () => {
    const { google } = client([
      json(
        {
          error: 'invalid_grant',
          error_description: 'Token has been expired or revoked.',
        },
        400,
      ),
    ]);
    await expect(
      google.refreshAccessToken('1//revoked'),
    ).rejects.toBeInstanceOf(GoogleInvalidGrantError);
  });

  it('reads the email from userinfo and lists calendars across pages', async () => {
    const { google, calls } = client([
      json({ email: 'Host@Example.com', email_verified: true }),
      json({
        items: [
          {
            id: 'host@example.com',
            summary: 'Host',
            primary: true,
            accessRole: 'owner',
          },
        ],
        nextPageToken: 'page2',
      }),
      json({
        items: [
          {
            id: 'team@group.calendar.google.com',
            summary: 'Team',
            summaryOverride: 'My team',
            accessRole: 'writer',
          },
        ],
      }),
    ]);
    await expect(google.getUserEmail('ya29')).resolves.toBe('host@example.com');
    await expect(google.listCalendars('ya29')).resolves.toEqual([
      {
        id: 'host@example.com',
        summary: 'Host',
        primary: true,
        accessRole: 'owner',
      },
      {
        id: 'team@group.calendar.google.com',
        summary: 'My team',
        primary: false,
        accessRole: 'writer',
      },
    ]);
    expect(calls[0].headers.Authorization).toBe('Bearer ya29');
    expect(calls[2].url).toContain('pageToken=page2');
  });

  it('queries freeBusy and ignores calendars that no longer exist', async () => {
    const { google, calls } = client([
      json({
        calendars: {
          'host@example.com': {
            busy: [
              { start: '2026-03-02T09:00:00Z', end: '2026-03-02T10:00:00Z' },
            ],
          },
          gone: {
            errors: [{ domain: 'global', reason: 'notFound' }],
            busy: [],
          },
        },
      }),
    ]);
    const busy = await google.freeBusy('ya29', {
      timeMin: new Date('2026-03-02T00:00:00Z'),
      timeMax: new Date('2026-03-03T00:00:00Z'),
      calendarIds: ['host@example.com', 'gone'],
    });
    expect(busy).toEqual([
      {
        start: Date.parse('2026-03-02T09:00:00Z'),
        end: Date.parse('2026-03-02T10:00:00Z'),
      },
    ]);
    expect(JSON.parse(calls[0].body!)).toEqual({
      timeMin: '2026-03-02T00:00:00.000Z',
      timeMax: '2026-03-03T00:00:00.000Z',
      items: [{ id: 'host@example.com' }, { id: 'gone' }],
    });
  });

  it('fails freeBusy when a calendar reports a backend error', async () => {
    const { google } = client([
      json({ calendars: { x: { errors: [{ reason: 'backendError' }] } } }),
    ]);
    await expect(
      google.freeBusy('ya29', {
        timeMin: new Date(),
        timeMax: new Date(),
        calendarIds: ['x'],
      }),
    ).rejects.toMatchObject({ reason: 'backendError' });
  });

  it('inserts the event with Meet and invitations', async () => {
    const { google, calls, sleeps } = client([
      json({
        id: 'evt1',
        hangoutLink: 'https://meet.google.com/abc-defg-hij',
        conferenceData: {
          createRequest: { status: { statusCode: 'success' } },
        },
      }),
    ]);
    const event = await google.insertEvent(
      'ya29',
      'host@example.com',
      eventInput,
    );
    expect(event).toEqual({
      id: EVENT_ID,
      meetUrl: 'https://meet.google.com/abc-defg-hij',
    });
    expect(sleeps).toEqual([]);
    const url = new URL(calls[0].url);
    expect(url.pathname).toBe(
      '/calendar/v3/calendars/host%40example.com/events',
    );
    expect(url.searchParams.get('conferenceDataVersion')).toBe('1');
    expect(url.searchParams.get('sendUpdates')).toBe('all');
    expect(JSON.parse(calls[0].body!)).toEqual({
      id: EVENT_ID,
      summary: '30 Minute Meeting – Ada',
      description: eventInput.description,
      start: {
        dateTime: '2026-03-02T08:00:00.000Z',
        timeZone: 'Europe/Berlin',
      },
      end: { dateTime: '2026-03-02T08:30:00.000Z', timeZone: 'Europe/Berlin' },
      attendees: [{ email: 'ada@example.com', displayName: 'Ada' }],
      conferenceData: {
        createRequest: {
          requestId: 'uid123',
          conferenceSolutionKey: { type: 'hangoutsMeet' },
        },
      },
      reminders: { useDefault: true },
    });
  });

  it('polls a pending conference until it is ready', async () => {
    const { google, calls, sleeps } = client([
      json({ id: EVENT_ID, ...pending }),
      json({ id: EVENT_ID, ...pending }),
      json({
        id: EVENT_ID,
        conferenceData: {
          createRequest: { status: { statusCode: 'success' } },
          entryPoints: [
            { entryPointType: 'phone', uri: 'tel:+1' },
            {
              entryPointType: 'video',
              uri: 'https://meet.google.com/xyz-abcd-efg',
            },
          ],
        },
      }),
    ]);
    const event = await google.insertEvent('ya29', 'primary', eventInput);
    expect(event.meetUrl).toBe('https://meet.google.com/xyz-abcd-efg');
    expect(sleeps).toEqual([500, 500]);
    expect(calls.slice(1).map((c) => c.method)).toEqual(['GET', 'GET']);
    expect(calls[1].url).toContain(
      `/events/${EVENT_ID}?conferenceDataVersion=1`,
    );
  });

  it('gives up polling after two attempts', async () => {
    const { google, calls, sleeps } = client([
      json({ id: EVENT_ID, ...pending }),
      json({ id: EVENT_ID, ...pending }),
      json({ id: EVENT_ID, ...pending }),
    ]);
    const event = await google.insertEvent('ya29', 'primary', eventInput);
    expect(event).toEqual({ id: EVENT_ID, meetUrl: null });
    expect(sleeps).toEqual([500, 500]);
    expect(calls).toHaveLength(3);
  });

  it('treats a failing poll as "no Meet link yet" instead of failing the insert', async () => {
    const { google, calls } = client([
      json({ id: EVENT_ID, ...pending }),
      json({ error: { code: 500, errors: [{ reason: 'backendError' }] } }, 500),
    ]);
    await expect(
      google.insertEvent('ya29', 'primary', eventInput),
    ).resolves.toEqual({ id: EVENT_ID, meetUrl: null });
    expect(calls.map((c) => c.method)).toEqual(['POST', 'GET']);

    const timeout = client([
      json({ id: EVENT_ID, ...pending }),
      new DOMException('The operation timed out', 'TimeoutError'),
    ]);
    await expect(
      timeout.google.insertEvent('ya29', 'primary', eventInput),
    ).resolves.toEqual({ id: EVENT_ID, meetUrl: null });
  });

  it('a 401 while polling refreshes and repeats only that GET, never the insert', async () => {
    const { auth, refreshes } = refreshingAuth();
    const { google, calls } = client([
      json({ id: EVENT_ID, ...pending }),
      json({ error: { code: 401, status: 'UNAUTHENTICATED' } }, 401),
      json({
        id: EVENT_ID,
        hangoutLink: 'https://meet.google.com/aaa-bbbb-ccc',
      }),
    ]);
    const event = await google.insertEvent(auth, 'primary', eventInput);
    expect(event.meetUrl).toBe('https://meet.google.com/aaa-bbbb-ccc');
    expect(refreshes).toHaveLength(1);
    expect(calls.map((c) => c.method)).toEqual(['POST', 'GET', 'GET']);
    expect(calls.map((c) => c.headers.Authorization)).toEqual([
      'Bearer ya29.stale',
      'Bearer ya29.stale',
      'Bearer ya29.fresh',
    ]);
  });

  it('a 401 on the insert refreshes and repeats the POST once', async () => {
    const { auth, refreshes } = refreshingAuth();
    const { google, calls } = client([
      json({ error: { code: 401, status: 'UNAUTHENTICATED' } }, 401),
      json({
        id: EVENT_ID,
        hangoutLink: 'https://meet.google.com/aaa-bbbb-ccc',
      }),
    ]);
    await google.insertEvent(auth, 'primary', eventInput);
    expect(refreshes).toHaveLength(1);
    expect(calls.map((c) => c.method)).toEqual(['POST', 'POST']);
  });

  it('retries the POST after a network failure and reconciles the 409 with the existing event', async () => {
    const { google, calls } = client([
      new TypeError('socket hang up'),
      json({ error: { code: 409, errors: [{ reason: 'duplicate' }] } }, 409),
      json({
        id: EVENT_ID,
        hangoutLink: 'https://meet.google.com/xxx-yyyy-zzz',
      }),
    ]);
    await expect(
      google.insertEvent('ya29', 'primary', eventInput),
    ).resolves.toEqual({
      id: EVENT_ID,
      meetUrl: 'https://meet.google.com/xxx-yyyy-zzz',
    });
    expect(calls.map((c) => c.method)).toEqual(['POST', 'POST', 'GET']);
    expect(JSON.parse(calls[1].body!)).toMatchObject({ id: EVENT_ID });
    expect(calls[2].url).toContain(`/events/${EVENT_ID}?`);
  });

  it('gives up after two failed POSTs', async () => {
    const { google, calls } = client([
      new TypeError('fetch failed'),
      json({ error: { code: 503, errors: [{ reason: 'backendError' }] } }, 503),
    ]);
    await expect(
      google.insertEvent('ya29', 'primary', eventInput),
    ).rejects.toMatchObject({ status: 503 });
    expect(calls).toHaveLength(2);
  });

  it('respects the deadline: no poll without budget, no request after it', async () => {
    const clock = { now: 1_000 };
    const { google, calls, sleeps } = client(
      [json({ id: EVENT_ID, ...pending })],
      clock,
    );
    const { auth } = refreshingAuth(clock.now + 1_200);
    await expect(
      google.insertEvent(auth, 'primary', eventInput),
    ).resolves.toEqual({ id: EVENT_ID, meetUrl: null });
    expect(sleeps).toEqual([]);
    expect(calls).toHaveLength(1);

    const expired = client([], { now: 5_000 });
    await expect(
      expired.google.freeBusy(refreshingAuth(4_999).auth, {
        timeMin: new Date(),
        timeMax: new Date(),
        calendarIds: ['primary'],
      }),
    ).rejects.toMatchObject({ status: 0, reason: 'timeout' });
    expect(expired.calls).toHaveLength(0);
  });

  it('derives base32hex event ids from the booking uid', () => {
    const id = googleEventId('Xy_-0123456789abcdefABCDEFghijklmn');
    expect(id).toMatch(/^[a-v0-9]{5,1024}$/);
    expect(googleEventId('Xy_-0123456789abcdefABCDEFghijklmn')).toBe(id);
    expect(googleEventId('Xy_-0123456789abcdefABCDEFghijklmn-r1')).not.toBe(id);
  });

  it('patches event times with sendUpdates=all', async () => {
    const { google, calls } = client([json({ id: 'evt1' })]);
    await google.patchEventTimes('ya29', 'primary', 'evt1', {
      start: new Date('2026-03-03T08:00:00Z'),
      end: new Date('2026-03-03T08:30:00Z'),
      timeZone: 'Europe/Berlin',
    });
    expect(calls[0].method).toBe('PATCH');
    expect(calls[0].url).toMatch(
      /\/calendars\/primary\/events\/evt1\?sendUpdates=all$/,
    );
    expect(JSON.parse(calls[0].body!)).toEqual({
      start: {
        dateTime: '2026-03-03T08:00:00.000Z',
        timeZone: 'Europe/Berlin',
      },
      end: { dateTime: '2026-03-03T08:30:00.000Z', timeZone: 'Europe/Berlin' },
    });
  });

  it('treats 404 and 410 on delete as already deleted', async () => {
    const { google, calls } = client([
      new Response(null, { status: 204 }),
      json({ error: { code: 410, errors: [{ reason: 'deleted' }] } }, 410),
      json({ error: { code: 404, errors: [{ reason: 'notFound' }] } }, 404),
      json({ error: { code: 500, errors: [{ reason: 'backendError' }] } }, 500),
    ]);
    await google.deleteEvent('ya29', 'primary', 'evt1');
    await google.deleteEvent('ya29', 'primary', 'evt1');
    await google.deleteEvent('ya29', 'primary', 'evt1');
    await expect(
      google.deleteEvent('ya29', 'primary', 'evt1'),
    ).rejects.toMatchObject({
      status: 500,
      reason: 'backendError',
    });
    expect(calls[0]).toMatchObject({ method: 'DELETE' });
    expect(calls[0].url).toContain('sendUpdates=all');
  });

  it('reports 401 and network failures as GoogleApiError', async () => {
    const { google } = client([
      json({ error: { code: 401, status: 'UNAUTHENTICATED' } }, 401),
      new TypeError('fetch failed'),
    ]);
    await expect(google.listCalendars('expired')).rejects.toMatchObject({
      status: 401,
      reason: 'UNAUTHENTICATED',
    });
    await expect(google.listCalendars('ya29')).rejects.toMatchObject({
      status: 0,
      reason: 'network',
    });
  });

  it('revokes a token', async () => {
    const { google, calls } = client([new Response(null, { status: 200 })]);
    await google.revoke('1//refresh');
    expect(calls[0].url).toBe('https://oauth2.googleapis.com/revoke');
    expect(calls[0].body).toBe('token=1%2F%2Frefresh');
  });
});
