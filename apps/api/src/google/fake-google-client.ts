import { randomBytes } from 'node:crypto';
import type { Interval } from '../availability/slots';
import {
  GOOGLE_SCOPES,
  GoogleApiError,
  GoogleClient,
  GoogleInvalidGrantError,
  type CreatedGoogleEvent,
  type GoogleCalendarEntry,
  type GoogleCredential,
  type GoogleEventInput,
  type GoogleEventTimes,
  type GoogleTokens,
} from './google-client';

export const FAKE_GOOGLE_EMAIL = 'fake@example.com';
export const FAKE_AUTH_CODE = 'fake-auth-code';

export interface FakeGoogleEvent extends GoogleEventInput {
  id: string;
  calendarId: string;
  meetUrl: string;
}

export interface FakeBusy extends Interval {
  calendarId: string;
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

function letters(count: number): string {
  return Array.from(randomBytes(count), (b) => LETTERS[b % 26]).join('');
}

/**
 * In-memory Google (GOOGLE_MODE=fake, contract §10, and e2e tests): OAuth
 * completes instantly as fake@example.com, free/busy is empty except for the
 * events created through it plus `busy`, events get fake Meet links. Set
 * `failure` to simulate an outage and `invalidGrant` to simulate a revoked
 * refresh token.
 */
export class FakeGoogleClient extends GoogleClient {
  readonly events = new Map<string, FakeGoogleEvent>();
  readonly deletedEventIds: string[] = [];
  readonly revokedTokens: string[] = [];
  readonly busy: FakeBusy[] = [];
  freeBusyCalls = 0;
  calendars: GoogleCalendarEntry[] = [
    {
      id: FAKE_GOOGLE_EMAIL,
      summary: FAKE_GOOGLE_EMAIL,
      primary: true,
      accessRole: 'owner',
    },
    {
      id: 'team@group.calendar.google.com',
      summary: 'Team',
      primary: false,
      accessRole: 'writer',
    },
    {
      id: 'en.german#holiday@group.v.calendar.google.com',
      summary: 'Holidays',
      primary: false,
      accessRole: 'reader',
    },
  ];
  failure: Error | null = null;
  invalidGrant = false;

  buildAuthUrl({
    state,
    redirectUri,
  }: {
    state: string;
    redirectUri: string;
  }): string {
    const params = new URLSearchParams({
      code: FAKE_AUTH_CODE,
      state,
      scope: GOOGLE_SCOPES.join(' '),
    });
    return `${redirectUri}?${params.toString()}`;
  }

  exchangeCode(code: string): Promise<GoogleTokens> {
    return this.run(() => {
      if (code !== FAKE_AUTH_CODE) throw new GoogleInvalidGrantError();
      return this.tokens(`fake-refresh-${letters(16)}`);
    });
  }

  refreshAccessToken(): Promise<GoogleTokens> {
    return this.run(() => {
      if (this.invalidGrant) throw new GoogleInvalidGrantError();
      return this.tokens(null);
    });
  }

  getUserEmail(auth: GoogleCredential): Promise<string> {
    return this.run(() => FAKE_GOOGLE_EMAIL, auth);
  }

  listCalendars(auth: GoogleCredential): Promise<GoogleCalendarEntry[]> {
    return this.run(() => this.calendars.map((c) => ({ ...c })), auth);
  }

  freeBusy(
    auth: GoogleCredential,
    input: { timeMin: Date; timeMax: Date; calendarIds: string[] },
  ): Promise<Interval[]> {
    return this.run(() => {
      this.freeBusyCalls++;
      const ids = new Set(input.calendarIds);
      const min = input.timeMin.getTime();
      const max = input.timeMax.getTime();
      const fromEvents = [...this.events.values()].map((e) => ({
        calendarId: e.calendarId,
        start: e.start.getTime(),
        end: e.end.getTime(),
      }));
      return [...fromEvents, ...this.busy]
        .filter((b) => ids.has(b.calendarId) && b.start < max && b.end > min)
        .map(({ start, end }) => ({ start, end }));
    }, auth);
  }

  insertEvent(
    auth: GoogleCredential,
    calendarId: string,
    input: GoogleEventInput,
  ): Promise<CreatedGoogleEvent> {
    return this.run(() => {
      const existing = this.events.get(input.id);
      if (existing) return { id: existing.id, meetUrl: existing.meetUrl };
      const meetUrl = `https://meet.google.com/fake-${letters(4)}-${letters(3)}`;
      this.events.set(input.id, { ...input, calendarId, meetUrl });
      return { id: input.id, meetUrl };
    }, auth);
  }

  patchEventTimes(
    auth: GoogleCredential,
    calendarId: string,
    eventId: string,
    times: GoogleEventTimes,
  ): Promise<void> {
    return this.run(() => {
      const event = this.events.get(eventId);
      if (!event || event.calendarId !== calendarId) {
        throw new GoogleApiError(404, 'notFound');
      }
      this.events.set(eventId, { ...event, ...times });
    }, auth);
  }

  deleteEvent(
    auth: GoogleCredential,
    _calendarId: string,
    eventId: string,
  ): Promise<void> {
    return this.run(() => {
      this.events.delete(eventId);
      this.deletedEventIds.push(eventId);
    }, auth);
  }

  revoke(token: string): Promise<void> {
    return this.run(() => {
      this.revokedTokens.push(token);
    });
  }

  private tokens(refreshToken: string | null): GoogleTokens {
    return {
      accessToken: `fake-access-${letters(16)}`,
      refreshToken,
      expiresAt: new Date(Date.now() + 3600_000),
      scope: GOOGLE_SCOPES.join(' '),
    };
  }

  /** Like Google: a call first needs a (possibly refreshed) access token. */
  private async run<T>(
    operation: () => T,
    auth?: GoogleCredential,
  ): Promise<T> {
    if (auth !== undefined && typeof auth !== 'string') await auth.token();
    if (this.failure) throw this.failure;
    return operation();
  }
}
