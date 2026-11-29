import { Injectable } from '@nestjs/common';
import { and, eq, gt, lt, ne } from 'drizzle-orm';
import { badRequest, calendarNotConnected } from '../common/api-error';
import { isValidTimeZone } from '../common/time';
import { DatabaseService } from '../database/database.service';
import {
  bookings,
  eventTypes,
  scheduleOverrides,
  scheduleRules,
  schedules,
  type EventTypeRow,
} from '../database/schema';
import { GoogleService } from '../google/google.service';
import {
  computeSlots,
  displayRange,
  hasCandidateSlots,
  SlotRangeError,
  subtractInterval,
  type Interval,
  type ScheduleInput,
  type SlotEventType,
  type SlotsResult,
} from './slots';

const MINUTE = 60_000;
/** Largest buffer an event type may have (event-type DTO), in ms. */
const MAX_BUFFER = 240 * MINUTE;

export interface GetSlotsInput {
  userId: string;
  eventType: Pick<EventTypeRow, 'scheduleId'> & SlotEventType;
  /** Inclusive `YYYY-MM-DD` dates in `timeZone`. */
  from: string;
  to: string;
  timeZone: string;
  /** Booking being rescheduled: its own time does not count as busy. */
  excludeBookingUid?: string;
  /** Skip the free/busy cache (booking checks). */
  fresh?: boolean;
  /** Epoch ms by which Google must have answered. */
  deadline?: number;
  now?: number;
}

/**
 * Bookable slots of a host (contract §5): host schedule ∩ ¬(Google
 * free/busy ∪ accepted VibeCal bookings). Requires an active Google
 * connection (409 calendar_not_connected) and never answers without
 * checking Google (503 calendar_unavailable).
 */
@Injectable()
export class AvailabilityService {
  constructor(
    private readonly database: DatabaseService,
    private readonly google: GoogleService,
  ) {}

  async getSlots(input: GetSlotsInput): Promise<SlotsResult> {
    const { userId, eventType, from, to, timeZone } = input;
    const now = input.now ?? Date.now();
    if (!isValidTimeZone(timeZone)) {
      throw badRequest('Invalid time zone', {
        timeZone: ['must be an IANA time zone'],
      });
    }
    let range: Interval;
    try {
      range = displayRange(from, to, timeZone);
    } catch (error) {
      if (error instanceof SlotRangeError) throw badRequest(error.message);
      throw error;
    }
    if (!this.google.isAvailable(userId)) throw calendarNotConnected();

    const schedule = this.loadSchedule(userId, eventType.scheduleId);
    const empty: SlotsResult = { timeZone, slots: {} };
    if (!schedule) return empty;
    const base = { schedule, eventType, from, to, timeZone, now };
    if (!hasCandidateSlots(base)) return empty;

    const window: Interval = {
      start: range.start - eventType.bufferBeforeMinutes * MINUTE,
      end:
        range.end +
        (eventType.durationMinutes + eventType.bufferAfterMinutes) * MINUTE,
    };
    let googleBusy = await this.google.getBusy(userId, window, {
      fresh: input.fresh,
      deadline: input.deadline,
    });
    const own = input.excludeBookingUid
      ? this.findAccepted(userId, input.excludeBookingUid)
      : undefined;
    if (own) googleBusy = subtractInterval(googleBusy, own);

    return computeSlots({
      ...base,
      busy: [
        ...googleBusy,
        ...this.bookingBusy(userId, window, input.excludeBookingUid),
      ],
    });
  }

  private loadSchedule(
    userId: string,
    scheduleId: string | null,
  ): ScheduleInput | null {
    const db = this.database.db;
    const schedule =
      (scheduleId
        ? db
            .select()
            .from(schedules)
            .where(
              and(eq(schedules.id, scheduleId), eq(schedules.userId, userId)),
            )
            .get()
        : undefined) ??
      db
        .select()
        .from(schedules)
        .where(and(eq(schedules.userId, userId), eq(schedules.isDefault, true)))
        .get();
    if (!schedule) return null;
    return {
      timeZone: schedule.timeZone,
      rules: db
        .select()
        .from(scheduleRules)
        .where(eq(scheduleRules.scheduleId, schedule.id))
        .all(),
      overrides: db
        .select()
        .from(scheduleOverrides)
        .where(eq(scheduleOverrides.scheduleId, schedule.id))
        .all(),
    };
  }

  /**
   * Accepted VibeCal bookings as busy time, each widened by the buffers of
   * its own event type (like Cal.diy), so a new slot keeps the buffer an
   * existing meeting asked for.
   */
  private bookingBusy(
    userId: string,
    window: Interval,
    excludeUid: string | undefined,
  ): Interval[] {
    return this.database.db
      .select({
        start: bookings.startTime,
        end: bookings.endTime,
        before: eventTypes.bufferBeforeMinutes,
        after: eventTypes.bufferAfterMinutes,
      })
      .from(bookings)
      .leftJoin(eventTypes, eq(eventTypes.id, bookings.eventTypeId))
      .where(
        and(
          eq(bookings.userId, userId),
          eq(bookings.status, 'accepted'),
          lt(
            bookings.startTime,
            new Date(window.end + MAX_BUFFER).toISOString(),
          ),
          gt(
            bookings.endTime,
            new Date(window.start - MAX_BUFFER).toISOString(),
          ),
          excludeUid ? ne(bookings.uid, excludeUid) : undefined,
        ),
      )
      .all()
      .map((row) => ({
        start: Date.parse(row.start) - (row.before ?? 0) * MINUTE,
        end: Date.parse(row.end) + (row.after ?? 0) * MINUTE,
      }))
      .filter((busy) => busy.start < window.end && busy.end > window.start);
  }

  private findAccepted(userId: string, uid: string): Interval | undefined {
    const row = this.database.db
      .select({ start: bookings.startTime, end: bookings.endTime })
      .from(bookings)
      .where(
        and(
          eq(bookings.userId, userId),
          eq(bookings.uid, uid),
          eq(bookings.status, 'accepted'),
        ),
      )
      .get();
    return row
      ? { start: Date.parse(row.start), end: Date.parse(row.end) }
      : undefined;
  }
}
