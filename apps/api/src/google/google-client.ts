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

export interface GoogleEventInput {
  summary: string;
  description: string;
  start: Date;
  end: Date;
  timeZone: string;
  attendee: { email: string; name: string };
  /** Idempotency key of the Meet create request (the booking uid). */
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
  abstract getUserEmail(accessToken: string): Promise<string>;
  abstract listCalendars(accessToken: string): Promise<GoogleCalendarEntry[]>;
  abstract freeBusy(
    accessToken: string,
    input: { timeMin: Date; timeMax: Date; calendarIds: string[] },
  ): Promise<Interval[]>;
  abstract insertEvent(
    accessToken: string,
    calendarId: string,
    input: GoogleEventInput,
  ): Promise<CreatedGoogleEvent>;
  abstract patchEventTimes(
    accessToken: string,
    calendarId: string,
    eventId: string,
    times: GoogleEventTimes,
  ): Promise<void>;
  /** Resolves when the event is gone; 404/410 count as already deleted. */
  abstract deleteEvent(
    accessToken: string,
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

const PENDING_POLLS = 3;
const PENDING_DELAY_MS = 500;

/** Plain `fetch` client against Google REST, no googleapis dependency. */
export class HttpGoogleClient extends GoogleClient {
  private readonly fetch: FetchLike;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly timeoutMs: number;

  constructor(private readonly options: HttpGoogleClientOptions) {
    super();
    this.fetch = options.fetch ?? ((input, init) => fetch(input, init));
    this.sleep =
      options.sleep ??
      ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.timeoutMs = options.timeoutMs ?? 10_000;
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

  async getUserEmail(accessToken: string): Promise<string> {
    const body = await this.json<{ email?: string }>(GOOGLE_USERINFO_URL, {
      headers: bearer(accessToken),
    });
    if (!body.email) throw new GoogleApiError(502, 'no_email');
    return body.email.toLowerCase();
  }

  async listCalendars(accessToken: string): Promise<GoogleCalendarEntry[]> {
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
      }>(`${GOOGLE_CALENDAR_API}/users/me/calendarList?${params.toString()}`, {
        headers: bearer(accessToken),
      });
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
    accessToken: string,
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
    }>(`${GOOGLE_CALENDAR_API}/freeBusy`, {
      method: 'POST',
      headers: { ...bearer(accessToken), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        timeMin: input.timeMin.toISOString(),
        timeMax: input.timeMax.toISOString(),
        items: input.calendarIds.map((id) => ({ id })),
      }),
    });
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
    accessToken: string,
    calendarId: string,
    input: GoogleEventInput,
  ): Promise<CreatedGoogleEvent> {
    const eventsUrl = `${GOOGLE_CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events`;
    let event = await this.json<GoogleEventResource>(
      `${eventsUrl}?conferenceDataVersion=1&sendUpdates=all`,
      {
        method: 'POST',
        headers: {
          ...bearer(accessToken),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          summary: input.summary,
          description: input.description,
          start: {
            dateTime: input.start.toISOString(),
            timeZone: input.timeZone,
          },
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
        }),
      },
    );
    if (!event.id) throw new GoogleApiError(502, 'no_event_id');
    const id = event.id;
    for (let poll = 0; poll < PENDING_POLLS && isPending(event); poll++) {
      await this.sleep(PENDING_DELAY_MS);
      event = await this.json<GoogleEventResource>(
        `${eventsUrl}/${encodeURIComponent(id)}?conferenceDataVersion=1`,
        { headers: bearer(accessToken) },
      );
    }
    return { id, meetUrl: meetUrlOf(event) };
  }

  async patchEventTimes(
    accessToken: string,
    calendarId: string,
    eventId: string,
    times: GoogleEventTimes,
  ): Promise<void> {
    await this.json(
      `${GOOGLE_CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?sendUpdates=all`,
      {
        method: 'PATCH',
        headers: {
          ...bearer(accessToken),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          start: {
            dateTime: times.start.toISOString(),
            timeZone: times.timeZone,
          },
          end: { dateTime: times.end.toISOString(), timeZone: times.timeZone },
        }),
      },
    );
  }

  async deleteEvent(
    accessToken: string,
    calendarId: string,
    eventId: string,
  ): Promise<void> {
    try {
      await this.request(
        `${GOOGLE_CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?sendUpdates=all`,
        { method: 'DELETE', headers: bearer(accessToken) },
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

  private async json<T>(url: string, init: RequestInit = {}): Promise<T> {
    const response = await this.request(url, init);
    const text = await response.text();
    return (text ? JSON.parse(text) : {}) as T;
  }

  private async request(url: string, init: RequestInit): Promise<Response> {
    let response: Response;
    try {
      response = await this.fetch(url, {
        ...init,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      throw new GoogleApiError(
        0,
        'network',
        `Google request failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (response.ok) return response;
    const reason = await errorReason(response);
    if (reason === 'invalid_grant') throw new GoogleInvalidGrantError();
    throw new GoogleApiError(response.status, reason);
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
