import { Injectable, Logger } from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  lt,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { AvailabilityService } from '../availability/availability.service';
import { localDate } from '../availability/slots';
import {
  badRequest,
  bookingLimit,
  conflict,
  notFound,
  slotUnavailable,
} from '../common/api-error';
import { newBookingUid, newId, nowIso } from '../common/ids';
import { isValidTimeZone } from '../common/time';
import { AppConfig } from '../config/app-config';
import { DatabaseService } from '../database/database.service';
import {
  bookings,
  eventTypes,
  user,
  type BookingRow,
  type EventTypeRow,
  type UserRow,
} from '../database/schema';
import { googleEventId, type GoogleEventInput } from '../google/google-client';
import { GoogleService } from '../google/google.service';
import type { BookingListStatus } from './bookings.dto';
import type { Booking, BookingPage, PublicBooking } from './bookings.types';
import { eventAttendeeName, eventDescription } from './event-text';
import { KeyedMutex } from './keyed-mutex';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DEFAULT_PAGE_SIZE = 50;
/**
 * Google time per booking write (free/busy check, insert or patch, Meet
 * polls), well under the ~30 s the web's /api proxy waits.
 */
const GOOGLE_BUDGET_MS = 18_000;

export interface BookInput {
  start: string;
  name: string;
  email: string;
  notes?: string;
  timeZone: string;
  locale?: 'de' | 'en';
  rescheduleUid?: string;
}

type EventTypeSummary = Pick<
  EventTypeRow,
  'id' | 'slug' | 'title' | 'durationMinutes'
>;

/**
 * Bookings (contract §7): public booking, reschedule and cancel with the
 * Google event as the source of the invitation, plus the host's list and
 * cancel. Every write for a host runs under that host's mutex.
 */
@Injectable()
export class BookingsService {
  private readonly logger = new Logger(BookingsService.name);
  private readonly mutex = new KeyedMutex();

  constructor(
    private readonly database: DatabaseService,
    private readonly availability: AvailabilityService,
    private readonly google: GoogleService,
    private readonly config: AppConfig,
  ) {}

  private get db() {
    return this.database.db;
  }

  /** Books (or, with `rescheduleUid`, moves) a slot of `eventType`. */
  async book(
    host: UserRow,
    eventType: EventTypeRow,
    input: BookInput,
  ): Promise<PublicBooking> {
    if (!isValidTimeZone(input.timeZone)) {
      throw badRequest('Invalid time zone', {
        timeZone: ['must be an IANA time zone'],
      });
    }
    const start = Date.parse(input.start);
    if (Number.isNaN(start)) {
      throw badRequest('Invalid start', {
        start: ['must be an ISO-8601 date-time'],
      });
    }
    const uid = await this.mutex.run(host.id, () => {
      const deadline = Date.now() + GOOGLE_BUDGET_MS;
      return input.rescheduleUid
        ? this.reschedule(
            host,
            eventType,
            input.rescheduleUid,
            start,
            input.timeZone,
            deadline,
          )
        : this.create(host, eventType, input, start, deadline);
    });
    return this.getPublic(uid);
  }

  getPublic(uid: string): PublicBooking {
    const row = this.db
      .select({
        booking: bookings,
        host: {
          name: user.name,
          username: user.username,
          timeZone: user.timeZone,
        },
        eventType: {
          id: eventTypes.id,
          slug: eventTypes.slug,
          title: eventTypes.title,
          durationMinutes: eventTypes.durationMinutes,
        },
      })
      .from(bookings)
      .innerJoin(user, eq(user.id, bookings.userId))
      .leftJoin(eventTypes, eq(eventTypes.id, bookings.eventTypeId))
      .where(eq(bookings.uid, uid))
      .get();
    if (!row) throw notFound('Booking not found');
    const { booking, host, eventType } = row;
    return {
      uid: booking.uid,
      title: booking.title,
      startTime: booking.startTime,
      endTime: booking.endTime,
      status: booking.status,
      meetUrl: booking.meetUrl,
      host,
      attendee: {
        name: booking.attendeeName,
        email: booking.attendeeEmail,
        timeZone: booking.attendeeTimeZone,
      },
      eventType: eventType?.id
        ? {
            slug: eventType.slug,
            title: eventType.title,
            durationMinutes: eventType.durationMinutes,
          }
        : null,
      cancellationReason: booking.cancellationReason,
      canChange: isChangeable(booking),
    };
  }

  async cancelPublic(
    uid: string,
    reason: string | undefined,
  ): Promise<PublicBooking> {
    const booking = this.db
      .select()
      .from(bookings)
      .where(eq(bookings.uid, uid))
      .get();
    if (!booking) throw notFound('Booking not found');
    await this.cancel(booking, 'attendee', reason);
    return this.getPublic(uid);
  }

  async cancelByHost(
    userId: string,
    idOrUid: string,
    reason: string | undefined,
  ): Promise<Booking> {
    const booking = this.findOwned(userId, idOrUid);
    await this.cancel(booking, 'host', reason);
    return this.get(userId, booking.id);
  }

  get(userId: string, idOrUid: string): Booking {
    const booking = this.findOwned(userId, idOrUid);
    const eventType = booking.eventTypeId
      ? this.db
          .select({
            id: eventTypes.id,
            slug: eventTypes.slug,
            title: eventTypes.title,
          })
          .from(eventTypes)
          .where(eq(eventTypes.id, booking.eventTypeId))
          .get()
      : undefined;
    return this.toBooking(booking, eventType ?? null);
  }

  /**
   * Host bookings: `upcoming` = accepted and not yet ended (ascending),
   * `past` = accepted and ended, `cancelled` (both descending by start).
   * Keyset pagination on (start_time, id).
   */
  list(
    userId: string,
    query: { status?: BookingListStatus; limit?: number; cursor?: string },
  ): BookingPage {
    const status = query.status ?? 'upcoming';
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const now = nowIso();
    const ascending = status === 'upcoming';
    const filters: (SQL | undefined)[] = [eq(bookings.userId, userId)];
    if (status === 'upcoming') {
      filters.push(eq(bookings.status, 'accepted'), gt(bookings.endTime, now));
    } else if (status === 'past') {
      filters.push(eq(bookings.status, 'accepted'), lte(bookings.endTime, now));
    } else {
      filters.push(eq(bookings.status, 'cancelled'));
    }
    if (query.cursor) {
      const [start, id] = decodeCursor(query.cursor);
      const after = ascending ? gt : lt;
      filters.push(
        or(
          after(bookings.startTime, start),
          and(eq(bookings.startTime, start), after(bookings.id, id)),
        ),
      );
    }
    const order = ascending ? asc : desc;
    const rows = this.db
      .select({
        booking: bookings,
        eventType: {
          id: eventTypes.id,
          slug: eventTypes.slug,
          title: eventTypes.title,
        },
      })
      .from(bookings)
      .leftJoin(eventTypes, eq(eventTypes.id, bookings.eventTypeId))
      .where(and(...filters))
      .orderBy(order(bookings.startTime), order(bookings.id))
      .limit(limit + 1)
      .all();
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      items: page.map((row) =>
        this.toBooking(row.booking, row.eventType?.id ? row.eventType : null),
      ),
      nextCursor:
        rows.length > limit && last
          ? encodeCursor(last.booking.startTime, last.booking.id)
          : null,
    };
  }

  manageUrl(uid: string): string {
    return `${this.config.webUrl}/booking/${uid}`;
  }

  private async create(
    host: UserRow,
    eventType: EventTypeRow,
    input: BookInput,
    start: number,
    deadline: number,
  ): Promise<string> {
    this.assertWithinLimits(host.id, input.email);
    await this.assertSlot(host.id, eventType, start, input.timeZone, deadline);
    const uid = newBookingUid();
    const end = start + eventType.durationMinutes * MINUTE;
    const notes = input.notes?.trim() ?? '';
    const event = this.eventInput(host, eventType, {
      uid,
      key: uid,
      start,
      end,
      attendeeName: input.name,
      attendeeEmail: input.email,
    });
    const created = await this.google.createEvent(host.id, event, deadline);
    const now = nowIso();
    try {
      this.db
        .insert(bookings)
        .values({
          id: newId(),
          uid,
          userId: host.id,
          eventTypeId: eventType.id,
          title: event.summary,
          startTime: new Date(start).toISOString(),
          endTime: new Date(end).toISOString(),
          attendeeName: input.name,
          attendeeEmail: input.email,
          attendeeTimeZone: input.timeZone,
          attendeeLocale: input.locale ?? host.locale,
          notes,
          status: 'accepted',
          googleCalendarId: created.calendarId,
          googleEventId: created.eventId,
          meetUrl: created.meetUrl,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    } catch (error) {
      await this.google
        .deleteEvent(host.id, created)
        .catch((cleanup: unknown) => {
          this.logger.warn(
            `Could not delete orphaned Google event: ${String(cleanup)}`,
          );
        });
      throw error;
    }
    return uid;
  }

  private async reschedule(
    host: UserRow,
    eventType: EventTypeRow,
    uid: string,
    start: number,
    timeZone: string,
    deadline: number,
  ): Promise<string> {
    const booking = this.db
      .select()
      .from(bookings)
      .where(and(eq(bookings.uid, uid), eq(bookings.userId, host.id)))
      .get();
    if (!booking) throw notFound('Booking to reschedule not found');
    if (booking.eventTypeId !== null && booking.eventTypeId !== eventType.id) {
      throw badRequest('rescheduleUid belongs to a different event type');
    }
    assertChangeable(booking);
    if (booking.rescheduleCount >= this.config.rescheduleLimit) {
      throw bookingLimit(
        'This booking cannot be rescheduled again, please cancel it and book a new time',
      );
    }
    await this.assertSlot(
      host.id,
      eventType,
      start,
      timeZone,
      deadline,
      booking.uid,
    );
    const end = start + eventType.durationMinutes * MINUTE;
    const ref =
      booking.googleCalendarId && booking.googleEventId
        ? {
            calendarId: booking.googleCalendarId,
            eventId: booking.googleEventId,
          }
        : null;
    const recreated = await this.google.moveEvent(
      host.id,
      ref,
      { start: new Date(start), end: new Date(end), timeZone: host.timeZone },
      this.eventInput(host, eventType, {
        uid: booking.uid,
        key: `${booking.uid}-r${booking.rescheduleCount + 1}`,
        start,
        end,
        attendeeName: booking.attendeeName,
        attendeeEmail: booking.attendeeEmail,
      }),
      deadline,
    );
    this.db
      .update(bookings)
      .set({
        startTime: new Date(start).toISOString(),
        endTime: new Date(end).toISOString(),
        eventTypeId: eventType.id,
        rescheduleCount: booking.rescheduleCount + 1,
        updatedAt: nowIso(),
        ...(recreated
          ? {
              googleCalendarId: recreated.calendarId,
              googleEventId: recreated.eventId,
              meetUrl: recreated.meetUrl ?? booking.meetUrl,
            }
          : {}),
      })
      .where(eq(bookings.id, booking.id))
      .run();
    return booking.uid;
  }

  private async cancel(
    booking: BookingRow,
    by: 'host' | 'attendee',
    reason: string | undefined,
  ): Promise<void> {
    await this.mutex.run(booking.userId, async () => {
      const current = this.db
        .select()
        .from(bookings)
        .where(eq(bookings.id, booking.id))
        .get();
      if (!current) throw notFound('Booking not found');
      assertChangeable(current);
      const removed =
        current.googleCalendarId && current.googleEventId
          ? await this.google.deleteEvent(current.userId, {
              calendarId: current.googleCalendarId,
              eventId: current.googleEventId,
            })
          : true;
      this.db
        .update(bookings)
        .set({
          status: 'cancelled',
          cancelledBy: by,
          cancellationReason: reason?.trim() ?? '',
          googleSyncPending: !removed,
          updatedAt: nowIso(),
        })
        .where(eq(bookings.id, current.id))
        .run();
    });
  }

  /**
   * Invitation-spam guard (contract §13 "Bookings"): per host at most
   * `BOOKING_LIMIT_PER_ATTENDEE` accepted future bookings per attendee email
   * and `BOOKING_LIMIT_PER_HOUR` bookings created in the last hour,
   * cancelled ones included. Runs under the host mutex.
   */
  private assertWithinLimits(userId: string, email: string): void {
    const now = Date.now();
    const perAttendee =
      this.db
        .select({ n: count() })
        .from(bookings)
        .where(
          and(
            eq(bookings.userId, userId),
            eq(bookings.status, 'accepted'),
            gt(bookings.startTime, new Date(now).toISOString()),
            sql`lower(${bookings.attendeeEmail}) = ${email.toLowerCase()}`,
          ),
        )
        .get()?.n ?? 0;
    if (perAttendee >= this.config.bookingLimitPerAttendee) {
      throw bookingLimit(
        'This email address already has the maximum number of upcoming bookings with this host',
      );
    }
    const lastHour =
      this.db
        .select({ n: count() })
        .from(bookings)
        .where(
          and(
            eq(bookings.userId, userId),
            gt(bookings.createdAt, new Date(now - HOUR).toISOString()),
          ),
        )
        .get()?.n ?? 0;
    if (lastHour >= this.config.bookingLimitPerHour) {
      throw bookingLimit(
        'This host received too many bookings in the last hour, please try again later',
      );
    }
  }

  /** `start` must be one of the freshly computed slots of its day (attendee time zone). */
  private async assertSlot(
    userId: string,
    eventType: EventTypeRow,
    start: number,
    timeZone: string,
    deadline: number,
    excludeBookingUid?: string,
  ): Promise<void> {
    const day = localDate(start, timeZone);
    const result = await this.availability.getSlots({
      userId,
      eventType,
      from: day,
      to: day,
      timeZone,
      excludeBookingUid,
      fresh: true,
      deadline,
    });
    if (!(result.slots[day] ?? []).includes(new Date(start).toISOString())) {
      throw slotUnavailable();
    }
  }

  private eventInput(
    host: UserRow,
    eventType: EventTypeSummary,
    booking: {
      uid: string;
      /** Idempotency key of this Google event: the uid, `${uid}-rN` when recreated. */
      key: string;
      start: number;
      end: number;
      attendeeName: string;
      attendeeEmail: string;
    },
  ): GoogleEventInput {
    const name = eventAttendeeName(booking.attendeeName);
    return {
      id: googleEventId(booking.key),
      summary: `${eventType.title} – ${name}`,
      description: eventDescription(this.manageUrl(booking.uid)),
      start: new Date(booking.start),
      end: new Date(booking.end),
      timeZone: host.timeZone,
      attendee: { email: booking.attendeeEmail, name },
      requestId: booking.key,
    };
  }

  private findOwned(userId: string, idOrUid: string): BookingRow {
    const booking = this.db
      .select()
      .from(bookings)
      .where(
        and(
          eq(bookings.userId, userId),
          or(eq(bookings.id, idOrUid), eq(bookings.uid, idOrUid)),
        ),
      )
      .get();
    if (!booking) throw notFound('Booking not found');
    return booking;
  }

  private toBooking(
    row: BookingRow,
    eventType: { id: string; slug: string; title: string } | null,
  ): Booking {
    return {
      id: row.id,
      uid: row.uid,
      title: row.title,
      startTime: row.startTime,
      endTime: row.endTime,
      status: row.status,
      attendee: {
        name: row.attendeeName,
        email: row.attendeeEmail,
        timeZone: row.attendeeTimeZone,
        locale: row.attendeeLocale,
      },
      notes: row.notes,
      eventType,
      meetUrl: row.meetUrl,
      googleEventId: row.googleEventId,
      cancellationReason: row.cancellationReason,
      cancelledBy: row.cancelledBy,
      rescheduleCount: row.rescheduleCount,
      googleSyncPending: row.googleSyncPending,
      manageUrl: this.manageUrl(row.uid),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}

function isChangeable(booking: BookingRow, now = Date.now()): boolean {
  return booking.status === 'accepted' && Date.parse(booking.startTime) > now;
}

function assertChangeable(booking: BookingRow): void {
  if (booking.status !== 'accepted') {
    throw conflict('This booking is already cancelled');
  }
  if (!isChangeable(booking)) {
    throw conflict('Past bookings cannot be changed');
  }
}

function encodeCursor(startTime: string, id: string): string {
  return Buffer.from(JSON.stringify([startTime, id])).toString('base64url');
}

function decodeCursor(cursor: string): [string, string] {
  try {
    const value: unknown = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    );
    if (
      Array.isArray(value) &&
      value.length === 2 &&
      typeof value[0] === 'string' &&
      typeof value[1] === 'string'
    ) {
      return [value[0], value[1]];
    }
  } catch {
    throw badRequest('Invalid cursor');
  }
  throw badRequest('Invalid cursor');
}
