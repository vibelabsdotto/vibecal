import { Injectable, Logger } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { Interval } from '../availability/slots';
import {
  ApiError,
  badRequest,
  calendarNotConnected,
  calendarUnavailable,
} from '../common/api-error';
import { CryptoService } from '../common/crypto.service';
import { newId, nowIso } from '../common/ids';
import { AppConfig } from '../config/app-config';
import { DatabaseService, type Db } from '../database/database.service';
import {
  googleCalendars,
  googleConnections,
  user,
  type GoogleCalendarRow,
  type GoogleConnectionRow,
} from '../database/schema';
import { BusyCache } from './busy-cache';
import {
  GoogleApiError,
  GoogleClient,
  GoogleInvalidGrantError,
  REQUIRED_CALENDAR_SCOPES,
  type GoogleAuth,
  type GoogleCalendarEntry,
  type GoogleEventInput,
  type GoogleEventTimes,
} from './google-client';
import type { UpdateGoogleDto } from './google.dto';
import type {
  CreatedEvent,
  GoogleEventRef,
  GoogleStatus,
} from './google.types';
import { createState, deriveStateKey, verifyState } from './oauth-state';

/** Refresh the access token when it expires within this window (contract §6). */
const REFRESH_MARGIN_MS = 60_000;
const WRITABLE_ROLES = new Set(['owner', 'writer']);
/** Time a best-effort cleanup delete of a half-created event may take. */
const CLEANUP_BUDGET_MS = 5_000;

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

class UnreadableTokenError extends Error {}

/**
 * Google Calendar connection of a user (contract §6): OAuth connect and
 * callback, encrypted token storage with refresh, calendar list sync, and
 * the calendar operations bookings and availability need. Every failure
 * surfaces as `calendar_not_connected` (409) or `calendar_unavailable` (503).
 */
@Injectable()
export class GoogleService {
  private readonly logger = new Logger(GoogleService.name);
  private readonly stateKey: Buffer;
  private readonly refreshes = new Map<string, Promise<string>>();
  private readonly busyCache = new BusyCache();

  constructor(
    private readonly database: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly config: AppConfig,
    private readonly client: GoogleClient,
  ) {
    this.stateKey = deriveStateKey(config.betterAuthSecret);
  }

  private get db(): Db {
    return this.database.db;
  }

  getStatus(userId: string): GoogleStatus {
    const connection = this.findConnection(userId);
    if (!connection) {
      return {
        connected: false,
        status: null,
        email: null,
        targetCalendarId: null,
        calendars: [],
      };
    }
    return {
      connected: true,
      status: connection.status,
      email: connection.googleEmail,
      targetCalendarId: connection.targetCalendarId,
      calendars: this.calendarRows(connection.id).map((row) => ({
        id: row.calendarId,
        summary: row.summary,
        primary: row.isPrimary,
        accessRole: row.accessRole,
        checkConflicts: row.checkConflicts,
      })),
    };
  }

  /** True when the user has an active connection (public `available` flag). */
  isAvailable(userId: string): boolean {
    return this.findConnection(userId)?.status === 'active';
  }

  createConnectUrl(userId: string): { url: string } {
    try {
      return {
        url: this.client.buildAuthUrl({
          state: createState(userId, this.stateKey),
          redirectUri: this.config.googleRedirectUri,
        }),
      };
    } catch (error) {
      if (
        error instanceof GoogleApiError &&
        error.reason === 'not_configured'
      ) {
        throw calendarUnavailable(
          'Google OAuth is not configured on this instance',
        );
      }
      throw error;
    }
  }

  /**
   * OAuth redirect target. Returns the `${WEB_URL}/settings?google=…` URL
   * to redirect the browser to; never throws.
   */
  async handleCallback(
    query: { code?: string; state?: string; error?: string },
    sessionUserId: string | null,
  ): Promise<string> {
    const settings = `${this.config.webUrl}/settings`;
    const fail = (reason: string) =>
      `${settings}?google=error&reason=${encodeURIComponent(reason)}`;

    const state = query.state ? verifyState(query.state, this.stateKey) : null;
    if (!state) return fail('invalid_state');
    if (sessionUserId === null) return fail('sign_in_required');
    if (sessionUserId !== state.userId) return fail('session_mismatch');
    if (query.error) {
      return fail(
        query.error === 'access_denied' ? 'access_denied' : 'oauth_error',
      );
    }
    if (!query.code) return fail('missing_code');
    const owner = this.db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, state.userId))
      .get();
    if (!owner) return fail('invalid_state');

    try {
      const tokens = await this.client.exchangeCode(
        query.code,
        this.config.googleRedirectUri,
      );
      const granted = new Set(tokens.scope.split(/\s+/));
      if (!REQUIRED_CALENDAR_SCOPES.every((scope) => granted.has(scope))) {
        return fail('missing_scope');
      }
      const email = await this.client.getUserEmail(tokens.accessToken);
      const calendars = await this.client.listCalendars(tokens.accessToken);

      const existing = this.findConnection(state.userId);
      const sameAccount = existing?.googleEmail === email;
      const refreshToken =
        tokens.refreshToken ??
        (sameAccount && existing
          ? this.readToken(existing.refreshTokenEnc)
          : null);
      if (!refreshToken) return fail('no_refresh_token');

      const now = nowIso();
      this.db.transaction((tx) => {
        let connectionId: string;
        const values = {
          googleEmail: email,
          accessTokenEnc: this.crypto.encrypt(tokens.accessToken),
          refreshTokenEnc: this.crypto.encrypt(refreshToken),
          expiresAt: tokens.expiresAt.toISOString(),
          scope: tokens.scope,
          status: 'active' as const,
          updatedAt: now,
        };
        if (existing) {
          connectionId = existing.id;
          tx.update(googleConnections)
            .set(values)
            .where(eq(googleConnections.id, existing.id))
            .run();
          if (!sameAccount) {
            tx.delete(googleCalendars)
              .where(eq(googleCalendars.connectionId, existing.id))
              .run();
          }
        } else {
          connectionId = newId();
          tx.insert(googleConnections)
            .values({
              id: connectionId,
              userId: state.userId,
              ...values,
              targetCalendarId: 'primary',
              createdAt: now,
            })
            .run();
        }
        const target =
          existing && sameAccount ? existing.targetCalendarId : 'primary';
        this.applyCalendars(tx, connectionId, calendars, target);
      });
      if (existing) this.refreshes.delete(existing.id);
      this.busyCache.invalidate(state.userId);
      return `${settings}?google=connected`;
    } catch (error) {
      const reason =
        error instanceof GoogleApiError && error.reason === 'not_configured'
          ? 'not_configured'
          : 'exchange_failed';
      this.logger.warn(`Google OAuth callback failed: ${describe(error)}`);
      return fail(reason);
    }
  }

  async syncCalendars(userId: string): Promise<GoogleStatus> {
    const calendars = await this.withGoogle(userId, (auth) =>
      this.client.listCalendars(auth),
    );
    const connection = this.requireConnection(userId);
    this.db.transaction((tx) =>
      this.applyCalendars(
        tx,
        connection.id,
        calendars,
        connection.targetCalendarId,
      ),
    );
    this.busyCache.invalidate(userId);
    return this.getStatus(userId);
  }

  update(userId: string, input: UpdateGoogleDto): GoogleStatus {
    const connection = this.requireConnection(userId);
    const rows = this.calendarRows(connection.id);
    const byId = new Map(rows.map((row) => [row.calendarId, row]));
    const details: Record<string, string[]> = {};
    if (input.targetCalendarId !== undefined) {
      const target = byId.get(input.targetCalendarId);
      if (!target || !WRITABLE_ROLES.has(target.accessRole)) {
        details.targetCalendarId = [
          'must be a known calendar with owner or writer access',
        ];
      }
    }
    const unknown = (input.conflictCalendarIds ?? []).filter(
      (id) => !byId.has(id),
    );
    if (unknown.length > 0) {
      details.conflictCalendarIds = [
        `unknown calendars: ${unknown.join(', ')}`,
      ];
    }
    if (Object.keys(details).length > 0) {
      throw badRequest('Invalid Google calendar settings', details);
    }
    this.db.transaction((tx) => {
      if (input.targetCalendarId !== undefined) {
        tx.update(googleConnections)
          .set({
            targetCalendarId: input.targetCalendarId,
            updatedAt: nowIso(),
          })
          .where(eq(googleConnections.id, connection.id))
          .run();
      }
      if (input.conflictCalendarIds !== undefined) {
        const wanted = new Set(input.conflictCalendarIds);
        for (const row of rows) {
          tx.update(googleCalendars)
            .set({ checkConflicts: wanted.has(row.calendarId) })
            .where(eq(googleCalendars.id, row.id))
            .run();
        }
      }
    });
    this.busyCache.invalidate(userId);
    return this.getStatus(userId);
  }

  /** Revokes the refresh token (best effort) and deletes the connection. Bookings stay. */
  async disconnect(userId: string): Promise<void> {
    const connection = this.findConnection(userId);
    if (!connection) return;
    try {
      await this.client.revoke(this.readToken(connection.refreshTokenEnc));
    } catch (error) {
      this.logger.warn(`Google token revoke failed: ${describe(error)}`);
    }
    this.db
      .delete(googleConnections)
      .where(eq(googleConnections.id, connection.id))
      .run();
    this.refreshes.delete(connection.id);
    this.busyCache.invalidate(userId);
  }

  /**
   * Busy intervals of the conflict calendars (primary if none is flagged).
   * Answers are cached for 60 s per host and window; `fresh` bypasses the
   * cache (booking checks). Every event write and every settings change of
   * the host invalidates it.
   */
  async getBusy(
    userId: string,
    range: Interval,
    options: { fresh?: boolean; deadline?: number } = {},
  ): Promise<Interval[]> {
    const key = `${range.start}:${range.end}`;
    if (!options.fresh) {
      const cached = this.busyCache.get(userId, key);
      if (cached) return cached;
    }
    const generation = this.busyCache.generation(userId);
    const busy = await this.withGoogle(
      userId,
      (auth, connection) =>
        this.client.freeBusy(auth, {
          timeMin: new Date(range.start),
          timeMax: new Date(range.end),
          calendarIds: this.conflictCalendarIds(connection.id),
        }),
      options.deadline,
    );
    this.busyCache.set(userId, key, busy, generation);
    return busy;
  }

  /** Drops the cached free/busy answers of a host. */
  invalidateBusy(userId: string): void {
    this.busyCache.invalidate(userId);
  }

  /**
   * Creates the booking event with Meet in the target calendar under the
   * fixed id `input.id`. If anything fails after the insert may have
   * reached Google, that event is deleted best-effort before the error
   * (503 `calendar_unavailable`) propagates.
   */
  async createEvent(
    userId: string,
    input: GoogleEventInput,
    deadline?: number,
  ): Promise<CreatedEvent> {
    return this.withGoogle(
      userId,
      (auth, connection) =>
        this.insertOrDiscard(userId, auth, connection.targetCalendarId, input),
      deadline,
    );
  }

  /**
   * Moves an existing event (PATCH, Meet link stays). If the event no longer
   * exists in Google, a new one is created from `recreate` instead.
   */
  async moveEvent(
    userId: string,
    ref: GoogleEventRef | null,
    times: GoogleEventTimes,
    recreate: GoogleEventInput,
    deadline?: number,
  ): Promise<CreatedEvent | null> {
    return this.withGoogle(
      userId,
      async (auth, connection) => {
        if (ref) {
          try {
            await this.client.patchEventTimes(
              auth,
              ref.calendarId,
              ref.eventId,
              times,
            );
            return null;
          } catch (error) {
            if (
              !(error instanceof GoogleApiError) ||
              (error.status !== 404 && error.status !== 410)
            ) {
              throw error;
            }
          } finally {
            this.busyCache.invalidate(userId);
          }
        }
        return this.insertOrDiscard(
          userId,
          auth,
          connection.targetCalendarId,
          recreate,
        );
      },
      deadline,
    );
  }

  /**
   * Deletes a booking event. Returns false (and does nothing) when the user
   * has no usable connection any more; throws `calendar_unavailable` on outages.
   */
  async deleteEvent(userId: string, ref: GoogleEventRef): Promise<boolean> {
    if (!this.isAvailable(userId)) return false;
    try {
      await this.withGoogle(userId, (auth) =>
        this.client.deleteEvent(auth, ref.calendarId, ref.eventId),
      );
      return true;
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.code === 'calendar_not_connected'
      ) {
        return false;
      }
      throw error;
    } finally {
      this.busyCache.invalidate(userId);
    }
  }

  private async insertOrDiscard(
    userId: string,
    auth: GoogleAuth,
    calendarId: string,
    input: GoogleEventInput,
  ): Promise<CreatedEvent> {
    try {
      const event = await this.client.insertEvent(auth, calendarId, input);
      return { calendarId, eventId: event.id, meetUrl: event.meetUrl };
    } catch (error) {
      try {
        await this.client.deleteEvent(
          { ...auth, deadline: Date.now() + CLEANUP_BUDGET_MS },
          calendarId,
          input.id,
        );
      } catch (cleanup) {
        this.logger.warn(
          `Could not delete half-created Google event ${input.id}: ${describe(cleanup)}`,
        );
      }
      throw error;
    } finally {
      this.busyCache.invalidate(userId);
    }
  }

  /**
   * Runs `operation` with a `GoogleAuth` for the user's active connection:
   * a 401 refreshes the token and repeats only the failed request (inside
   * the client), never the whole operation.
   */
  private async withGoogle<T>(
    userId: string,
    operation: (
      auth: GoogleAuth,
      connection: GoogleConnectionRow,
    ) => Promise<T>,
    deadline?: number,
  ): Promise<T> {
    const connection = this.findConnection(userId);
    if (!connection || connection.status !== 'active') {
      throw calendarNotConnected();
    }
    let current: Promise<string> | null = null;
    const auth: GoogleAuth = {
      token: () => (current ??= this.accessToken(connection)),
      refresh: () => (current = this.accessToken(connection, true)),
      deadline,
    };
    try {
      return await operation(auth, connection);
    } catch (error) {
      if (
        error instanceof GoogleInvalidGrantError ||
        error instanceof UnreadableTokenError
      ) {
        this.markInvalid(connection.id);
        this.busyCache.invalidate(userId);
        throw calendarNotConnected(
          'Google Calendar access was revoked, please reconnect',
        );
      }
      if (error instanceof ApiError) throw error;
      this.logger.warn(`Google request failed: ${describe(error)}`);
      throw calendarUnavailable();
    }
  }

  private accessToken(
    connection: GoogleConnectionRow,
    force = false,
  ): Promise<string> {
    if (
      !force &&
      Date.parse(connection.expiresAt) - Date.now() > REFRESH_MARGIN_MS
    ) {
      return Promise.resolve(this.readToken(connection.accessTokenEnc));
    }
    const pending = this.refreshes.get(connection.id);
    if (pending) return pending;
    const refresh = this.refresh(connection).finally(() =>
      this.refreshes.delete(connection.id),
    );
    this.refreshes.set(connection.id, refresh);
    return refresh;
  }

  private async refresh(connection: GoogleConnectionRow): Promise<string> {
    const tokens = await this.client.refreshAccessToken(
      this.readToken(connection.refreshTokenEnc),
    );
    this.db
      .update(googleConnections)
      .set({
        accessTokenEnc: this.crypto.encrypt(tokens.accessToken),
        expiresAt: tokens.expiresAt.toISOString(),
        ...(tokens.refreshToken
          ? { refreshTokenEnc: this.crypto.encrypt(tokens.refreshToken) }
          : {}),
        ...(tokens.scope ? { scope: tokens.scope } : {}),
        updatedAt: nowIso(),
      })
      .where(eq(googleConnections.id, connection.id))
      .run();
    return tokens.accessToken;
  }

  private markInvalid(connectionId: string): void {
    this.db
      .update(googleConnections)
      .set({ status: 'invalid', updatedAt: nowIso() })
      .where(eq(googleConnections.id, connectionId))
      .run();
  }

  private readToken(encrypted: string): string {
    try {
      return this.crypto.decrypt(encrypted);
    } catch {
      throw new UnreadableTokenError('Stored Google token cannot be decrypted');
    }
  }

  /**
   * Mirrors Google's calendar list. New calendars start without conflict
   * checking, except the primary one on the very first sync. The target
   * calendar falls back to the primary one if it is gone or not writable.
   */
  private applyCalendars(
    tx: Tx,
    connectionId: string,
    entries: GoogleCalendarEntry[],
    currentTarget: string,
  ): void {
    const existing = tx
      .select()
      .from(googleCalendars)
      .where(eq(googleCalendars.connectionId, connectionId))
      .all();
    const firstSync = existing.length === 0;
    const byId = new Map(existing.map((row) => [row.calendarId, row]));
    const seen = new Set<string>();
    for (const entry of entries) {
      seen.add(entry.id);
      const row = byId.get(entry.id);
      if (row) {
        tx.update(googleCalendars)
          .set({
            summary: entry.summary,
            isPrimary: entry.primary,
            accessRole: entry.accessRole,
          })
          .where(eq(googleCalendars.id, row.id))
          .run();
      } else {
        tx.insert(googleCalendars)
          .values({
            id: newId(),
            connectionId,
            calendarId: entry.id,
            summary: entry.summary,
            isPrimary: entry.primary,
            accessRole: entry.accessRole,
            checkConflicts: firstSync && entry.primary,
          })
          .run();
      }
    }
    for (const row of existing) {
      if (!seen.has(row.calendarId)) {
        tx.delete(googleCalendars).where(eq(googleCalendars.id, row.id)).run();
      }
    }
    const targetEntry = entries.find((entry) => entry.id === currentTarget);
    const primary = entries.find((entry) => entry.primary);
    const target =
      targetEntry && WRITABLE_ROLES.has(targetEntry.accessRole)
        ? targetEntry.id
        : (primary?.id ?? 'primary');
    tx.update(googleConnections)
      .set({ targetCalendarId: target, updatedAt: nowIso() })
      .where(eq(googleConnections.id, connectionId))
      .run();
  }

  private conflictCalendarIds(connectionId: string): string[] {
    const rows = this.calendarRows(connectionId);
    const flagged = rows.filter((row) => row.checkConflicts);
    if (flagged.length > 0) return flagged.map((row) => row.calendarId);
    const primary = rows.find((row) => row.isPrimary);
    return [primary?.calendarId ?? 'primary'];
  }

  private calendarRows(connectionId: string): GoogleCalendarRow[] {
    return this.db
      .select()
      .from(googleCalendars)
      .where(eq(googleCalendars.connectionId, connectionId))
      .orderBy(googleCalendars.summary)
      .all()
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
  }

  private findConnection(userId: string): GoogleConnectionRow | undefined {
    return this.db
      .select()
      .from(googleConnections)
      .where(eq(googleConnections.userId, userId))
      .get();
  }

  private requireConnection(userId: string): GoogleConnectionRow {
    const connection = this.findConnection(userId);
    if (!connection) throw calendarNotConnected();
    return connection;
  }
}

function describe(error: unknown): string {
  if (error instanceof GoogleApiError) return `${error.status} ${error.reason}`;
  return error instanceof Error ? error.message : String(error);
}
