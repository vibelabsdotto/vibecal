import { createHash } from 'node:crypto';
import type { Interval } from '../availability/slots';

/** OAuth scopes of contract §6. */
export const GOOGLE_SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.readonly',
] as const;

export const REQUIRED_CALENDAR_SCOPES = GOOGLE_SCOPES.slice(2);

export const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
export const GOOGLE_USERINFO_URL =
  'https://openidconnect.googleapis.com/v1/userinfo';
export const GOOGLE_CALENDAR_API = 'https://www.googleapis.com/calendar/v3';

export interface GoogleTokens {
  accessToken: string;
  /** Google omits it on refresh and sometimes on re-consent. */
  refreshToken: string | null;
  expiresAt: Date;
  scope: string;
}

export interface GoogleCalendarEntry {
  id: string;
  summary: string;
  primary: boolean;
  accessRole: string;
}

/**
 * Access to Google for one operation. `refresh` (when given) is called once
 * per request after a 401, and only that request is repeated. No request
 * starts after `deadline` (epoch ms), and none runs past it.
 */
export interface GoogleAuth {
  token(): Promise<string>;
  refresh?(): Promise<string>;
  deadline?: number;
}

/** A plain access token or a refreshable `GoogleAuth`. */
export type GoogleCredential = string | GoogleAuth;

/**
 * Deterministic Google event id for an idempotency key (booking uid, or
 * `${uid}-r${n}` for a recreated event). Google requires base32hex
 * `[a-v0-9]{5,1024}`; hex digits plus the `vc` prefix satisfy that.
 */
export function googleEventId(key: string): string {
  return `vc${createHash('sha256').update(key).digest('hex')}`;
}

export interface GoogleEventInput {
  /** Event id chosen by VibeCal (`googleEventId(requestId)`), so a retried insert cannot duplicate. */
  id: string;
  summary: string;
  description: string;
  start: Date;
  end: Date;
  timeZone: string;
  attendee: { email: string; name: string };
  /** Idempotency key of the Meet create request; unique per created event. */
  requestId: string;
}

export interface GoogleEventTimes {
  start: Date;
  end: Date;
  timeZone: string;
}

export interface CreatedGoogleEvent {
  id: string;
  meetUrl: string | null;
}

/** Any non-success answer (or network failure, status 0) from Google. */
export class GoogleApiError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
    message?: string,
  ) {
    super(message ?? `Google API error ${status}: ${reason}`);
    this.name = 'GoogleApiError';
  }
}

/** The refresh token is revoked or expired; the user must reconnect. */
export class GoogleInvalidGrantError extends GoogleApiError {
  constructor(message = 'Google refused the refresh token (invalid_grant)') {
    super(400, 'invalid_grant', message);
    this.name = 'GoogleInvalidGrantError';
  }
}

/**
 * Google OAuth + Calendar operations VibeCal needs (contract §6). The DI
 * token is this class; `HttpGoogleClient` talks to Google, `FakeGoogleClient`
 * is the in-memory stand-in for GOOGLE_MODE=fake and tests.
 */
export abstract class GoogleClient {
  abstract buildAuthUrl(input: { state: string; redirectUri: string }): string;
  abstract exchangeCode(
    code: string,
    redirectUri: string,
  ): Promise<GoogleTokens>;
  abstract refreshAccessToken(refreshToken: string): Promise<GoogleTokens>;
  abstract getUserEmail(auth: GoogleCredential): Promise<string>;
  abstract listCalendars(
    auth: GoogleCredential,
  ): Promise<GoogleCalendarEntry[]>;
  abstract freeBusy(
    auth: GoogleCredential,
    input: { timeMin: Date; timeMax: Date; calendarIds: string[] },
  ): Promise<Interval[]>;
  /**
   * Inserts the event with `input.id`. A 409 (an earlier attempt already
   * created it) is reconciled by reading the existing event. The Meet link
   * may be null when the conference is still pending or polling failed.
   */
  abstract insertEvent(
    auth: GoogleCredential,
    calendarId: string,
    input: GoogleEventInput,
  ): Promise<CreatedGoogleEvent>;
  abstract patchEventTimes(
    auth: GoogleCredential,
    calendarId: string,
    eventId: string,
    times: GoogleEventTimes,
  ): Promise<void>;
  /** Resolves when the event is gone; 404/410 count as already deleted. */
  abstract deleteEvent(
    auth: GoogleCredential,
    calendarId: string,
    eventId: string,
  ): Promise<void>;
  abstract revoke(token: string): Promise<void>;
}

export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface HttpGoogleClientOptions {
  clientId: string | null;
  clientSecret: string | null;
  fetch?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** Per-request timeout, default 8 s. */
  timeoutMs?: number;
}

interface GoogleEventResource {
  id?: string;
  hangoutLink?: string;
  conferenceData?: {
    createRequest?: { status?: { statusCode?: string } };
    entryPoints?: { entryPointType?: string; uri?: string }[];
  };
}

interface RequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

const PENDING_POLLS = 2;
const PENDING_DELAY_MS = 500;
/** A poll only starts when at least this much of the deadline is left after the delay. */
const MIN_POLL_BUDGET_MS = 1_000;
/** The insert POST is sent at most twice (network failure or 5xx). */
const INSERT_ATTEMPTS = 2;

/** Plain `fetch` client against Google REST, no googleapis dependency. */
export class HttpGoogleClient extends GoogleClient {
  private readonly fetch: FetchLike;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private readonly timeoutMs: number;

  constructor(private readonly options: HttpGoogleClientOptions) {
    super();
    this.fetch = options.fetch ?? ((input, init) => fetch(input, init));
    this.sleep =
      options.sleep ??
      ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.now = options.now ?? (() => Date.now());
    this.timeoutMs = options.timeoutMs ?? 8_000;
  }

  buildAuthUrl({
    state,
    redirectUri,
  }: {
    state: string;
    redirectUri: string;
  }): string {
    const params = new URLSearchParams({
      client_id: this.credentials().clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: GOOGLE_SCOPES.join(' '),
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
      state,
    });
    return `${GOOGLE_AUTH_URL}?${params.toString()}`;
  }

  async exchangeCode(code: string, redirectUri: string): Promise<GoogleTokens> {
    const { clientId, clientSecret } = this.credentials();
    return this.tokenRequest({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      client_secret: clientSecret,
    });
  }

  async refreshAccessToken(refreshToken: string): Promise<GoogleTokens> {
    const { clientId, clientSecret } = this.credentials();
    return this.tokenRequest({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
    });
  }

  async getUserEmail(auth: GoogleCredential): Promise<string> {
    const body = await this.json<{ email?: string }>(
      GOOGLE_USERINFO_URL,
      {},
      auth,
    );
    if (!body.email) throw new GoogleApiError(502, 'no_email');
    return body.email.toLowerCase();
  }

  async listCalendars(auth: GoogleCredential): Promise<GoogleCalendarEntry[]> {
    const calendars: GoogleCalendarEntry[] = [];
    let pageToken: string | undefined;
    do {
      const params = new URLSearchParams({ maxResults: '250' });
      if (pageToken) params.set('pageToken', pageToken);
      const page = await this.json<{
        items?: {
          id: string;
          summary?: string;
          summaryOverride?: string;
          primary?: boolean;
          accessRole?: string;
        }[];
        nextPageToken?: string;
      }>(
        `${GOOGLE_CALENDAR_API}/users/me/calendarList?${params.toString()}`,
        {},
        auth,
      );
      for (const item of page.items ?? []) {
        calendars.push({
          id: item.id,
          summary: item.summaryOverride ?? item.summary ?? item.id,
          primary: item.primary === true,
          accessRole: item.accessRole ?? 'reader',
        });
      }
      pageToken = page.nextPageToken;
    } while (pageToken);
    return calendars;
  }

  async freeBusy(
    auth: GoogleCredential,
    input: { timeMin: Date; timeMax: Date; calendarIds: string[] },
  ): Promise<Interval[]> {
    if (input.calendarIds.length === 0) return [];
    const body = await this.json<{
      calendars?: Record<
        string,
        {
          busy?: { start: string; end: string }[];
          errors?: { reason?: string }[];
        }
      >;
    }>(
      `${GOOGLE_CALENDAR_API}/freeBusy`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          timeMin: input.timeMin.toISOString(),
          timeMax: input.timeMax.toISOString(),
          items: input.calendarIds.map((id) => ({ id })),
        }),
      },
      auth,
    );
    const busy: Interval[] = [];
    for (const calendar of Object.values(body.calendars ?? {})) {
      const failure = calendar.errors?.find((e) => e.reason !== 'notFound');
      if (failure) {
        throw new GoogleApiError(502, failure.reason ?? 'freebusy_error');
      }
      for (const period of calendar.busy ?? []) {
        busy.push({
          start: Date.parse(period.start),
          end: Date.parse(period.end),
        });
      }
    }
    return busy;
  }

  async insertEvent(
    auth: GoogleCredential,
    calendarId: string,
    input: GoogleEventInput,
  ): Promise<CreatedGoogleEvent> {
    const eventsUrl = `${GOOGLE_CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events`;
    const eventUrl = `${eventsUrl}/${encodeURIComponent(input.id)}?conferenceDataVersion=1`;
    const body = JSON.stringify({
      id: input.id,
      summary: input.summary,
      description: input.description,
      start: { dateTime: input.start.toISOString(), timeZone: input.timeZone },
      end: { dateTime: input.end.toISOString(), timeZone: input.timeZone },
      attendees: [
        { email: input.attendee.email, displayName: input.attendee.name },
      ],
      conferenceData: {
        createRequest: {
          requestId: input.requestId,
          conferenceSolutionKey: { type: 'hangoutsMeet' },
        },
      },
      reminders: { useDefault: true },
    });
    let event: GoogleEventResource;
    try {
      event = await this.postEvent(
        `${eventsUrl}?conferenceDataVersion=1&sendUpdates=all`,
        body,
        auth,
      );
    } catch (error) {
      if (!(error instanceof GoogleApiError) || error.status !== 409) {
        throw error;
      }
      event = await this.json<GoogleEventResource>(eventUrl, {}, auth);
    }
    const deadline = typeof auth === 'string' ? undefined : auth.deadline;
    for (let poll = 0; poll < PENDING_POLLS && isPending(event); poll++) {
      if (
        deadline !== undefined &&
        deadline - this.now() < PENDING_DELAY_MS + MIN_POLL_BUDGET_MS
      ) {
        break;
      }
      await this.sleep(PENDING_DELAY_MS);
      try {
        event = await this.json<GoogleEventResource>(eventUrl, {}, auth);
      } catch {
        break;
      }
    }
    return { id: input.id, meetUrl: meetUrlOf(event) };
  }

  private async postEvent(
    url: string,
    body: string,
    auth: GoogleCredential,
  ): Promise<GoogleEventResource> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.json<GoogleEventResource>(
          url,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
          },
          auth,
        );
      } catch (error) {
        const retryable =
          error instanceof GoogleApiError &&
          (error.status === 0 || error.status >= 500);
        if (!retryable || attempt >= INSERT_ATTEMPTS) throw error;
      }
    }
  }

  async patchEventTimes(
    auth: GoogleCredential,
    calendarId: string,
    eventId: string,
    times: GoogleEventTimes,
  ): Promise<void> {
    await this.json(
      `${GOOGLE_CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?sendUpdates=all`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          start: {
            dateTime: times.start.toISOString(),
            timeZone: times.timeZone,
          },
          end: { dateTime: times.end.toISOString(), timeZone: times.timeZone },
        }),
      },
      auth,
    );
  }

  async deleteEvent(
    auth: GoogleCredential,
    calendarId: string,
    eventId: string,
  ): Promise<void> {
    try {
      await this.request(
        `${GOOGLE_CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?sendUpdates=all`,
        { method: 'DELETE' },
        auth,
      );
    } catch (error) {
      if (
        error instanceof GoogleApiError &&
        (error.status === 404 || error.status === 410)
      ) {
        return;
      }
      throw error;
    }
  }

  async revoke(token: string): Promise<void> {
    await this.request(GOOGLE_REVOKE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token }).toString(),
    });
  }

  private credentials(): { clientId: string; clientSecret: string } {
    const { clientId, clientSecret } = this.options;
    if (!clientId || !clientSecret) {
      throw new GoogleApiError(
        0,
        'not_configured',
        'Google OAuth is not configured',
      );
    }
    return { clientId, clientSecret };
  }

  private async tokenRequest(
    params: Record<string, string>,
  ): Promise<GoogleTokens> {
    const body = await this.json<{
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
    }>(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
    });
    if (!body.access_token) throw new GoogleApiError(502, 'no_access_token');
    return {
      accessToken: body.access_token,
      refreshToken: body.refresh_token ?? null,
      expiresAt: new Date(Date.now() + (body.expires_in ?? 3600) * 1000),
      scope: body.scope ?? '',
    };
  }

  private async json<T>(
    url: string,
    init: RequestOptions = {},
    auth?: GoogleCredential,
  ): Promise<T> {
    const response = await this.request(url, init, auth);
    const text = await response.text();
    return (text ? JSON.parse(text) : {}) as T;
  }

  /** One request; after a 401 it refreshes the token once and repeats only this request. */
  private async request(
    url: string,
    init: RequestOptions,
    auth?: GoogleCredential,
  ): Promise<Response> {
    const source: GoogleAuth | undefined =
      typeof auth === 'string' ? { token: () => Promise.resolve(auth) } : auth;
    let response = await this.send(
      url,
      init,
      source ? await source.token() : undefined,
      source?.deadline,
    );
    if (response.status === 401 && source?.refresh) {
      response = await this.send(
        url,
        init,
        await source.refresh(),
        source.deadline,
      );
    }
    if (response.ok) return response;
    const reason = await errorReason(response);
    if (reason === 'invalid_grant') throw new GoogleInvalidGrantError();
    throw new GoogleApiError(response.status, reason);
  }

  private async send(
    url: string,
    init: RequestOptions,
    accessToken: string | undefined,
    deadline: number | undefined,
  ): Promise<Response> {
    const timeout = Math.min(
      this.timeoutMs,
      deadline === undefined ? Infinity : deadline - this.now(),
    );
    if (timeout <= 0) {
      throw new GoogleApiError(0, 'timeout', 'Google time budget exhausted');
    }
    const headers = accessToken
      ? { ...init.headers, ...bearer(accessToken) }
      : init.headers;
    try {
      return await this.fetch(url, {
        ...init,
        headers,
        signal: AbortSignal.timeout(timeout),
      });
    } catch (error) {
      throw new GoogleApiError(
        0,
        'network',
        `Google request failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}

function bearer(accessToken: string): Record<string, string> {
  return { Authorization: `Bearer ${accessToken}` };
}

function isPending(event: GoogleEventResource): boolean {
  return event.conferenceData?.createRequest?.status?.statusCode === 'pending';
}

export function meetUrlOf(event: GoogleEventResource): string | null {
  if (event.hangoutLink) return event.hangoutLink;
  const video = event.conferenceData?.entryPoints?.find(
    (entry) => entry.entryPointType === 'video',
  );
  return video?.uri ?? null;
}

async function errorReason(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      error?: string | { status?: string; errors?: { reason?: string }[] };
    };
    if (typeof body.error === 'string') return body.error;
    return (
      body.error?.errors?.[0]?.reason ??
      body.error?.status ??
      `http_${response.status}`
    );
  } catch {
    return `http_${response.status}`;
  }
}
