import { TZDate } from '@date-fns/tz';
import { isValidDate } from '../common/time';

/**
 * Pure slot engine (contract §5), ported from the semantics of Cal.diy
 * `packages/features/schedules/lib/slots.ts` and `getUserAvailability.ts`.
 * All instants are epoch milliseconds; no I/O, `now` is passed in.
 */

export const MAX_RANGE_DAYS = 42;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export interface Interval {
  start: number;
  end: number;
}

export interface ScheduleRuleInput {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

export interface ScheduleOverrideInput {
  date: string;
  startMinute: number | null;
  endMinute: number | null;
}

export interface ScheduleInput {
  timeZone: string;
  rules: ScheduleRuleInput[];
  overrides: ScheduleOverrideInput[];
}

export interface SlotEventType {
  durationMinutes: number;
  slotIntervalMinutes: number | null;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  minimumNoticeMinutes: number;
  bookingWindowDays: number;
}

export interface SlotsResult {
  timeZone: string;
  slots: Record<string, string[]>;
}

export class SlotRangeError extends Error {}

/** Adds `days` to a `YYYY-MM-DD` calendar date. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** 0 = Sunday … 6 = Saturday for a calendar date. */
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Calendar date (`YYYY-MM-DD`) of an instant in `timeZone`. */
export function localDate(instant: number, timeZone: string): string {
  const local = new TZDate(instant, timeZone);
  const y = String(local.getFullYear()).padStart(4, '0');
  const m = String(local.getMonth() + 1).padStart(2, '0');
  const d = String(local.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * The instant of wall-clock `minute` (0–1440) on `date` in `timeZone`.
 * Non-existent times in a DST gap move forward by the gap (02:30 → 03:30);
 * ambiguous times in a DST overlap resolve to the first occurrence.
 */
export function zonedTime(
  date: string,
  minute: number,
  timeZone: string,
): number {
  const [y, m, d] = date.split('-').map(Number);
  return new TZDate(
    y,
    m - 1,
    d,
    Math.floor(minute / 60),
    minute % 60,
    timeZone,
  ).getTime();
}

/**
 * `from`/`to` (inclusive local dates of the display time zone) → half-open
 * UTC range `[start of from, start of to+1)`. Throws SlotRangeError when the
 * dates are invalid, reversed or span more than MAX_RANGE_DAYS.
 */
export function displayRange(
  from: string,
  to: string,
  timeZone: string,
): Interval {
  if (!isValidDate(from) || !isValidDate(to)) {
    throw new SlotRangeError('from and to must be dates in YYYY-MM-DD form');
  }
  const days = (Date.parse(to) - Date.parse(from)) / DAY + 1;
  if (days < 1) throw new SlotRangeError('to must not be before from');
  if (days > MAX_RANGE_DAYS) {
    throw new SlotRangeError(
      `The range may span at most ${MAX_RANGE_DAYS} days`,
    );
  }
  return {
    start: zonedTime(from, 0, timeZone),
    end: zonedTime(addDays(to, 1), 0, timeZone),
  };
}

/** Sorts and merges overlapping or touching intervals. */
export function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = intervals
    .filter((i) => i.end > i.start)
    .sort((a, b) => a.start - b.start);
  const merged: Interval[] = [];
  for (const interval of sorted) {
    const last = merged[merged.length - 1];
    if (last && interval.start <= last.end) {
      last.end = Math.max(last.end, interval.end);
    } else {
      merged.push({ ...interval });
    }
  }
  return merged;
}

/** `intervals` minus `cut`, each interval split where `cut` overlaps it. */
export function subtractInterval(
  intervals: Interval[],
  cut: Interval,
): Interval[] {
  return intervals.flatMap((i) => {
    if (cut.end <= i.start || cut.start >= i.end) return [i];
    const parts: Interval[] = [];
    if (i.start < cut.start) parts.push({ start: i.start, end: cut.start });
    if (cut.end < i.end) parts.push({ start: cut.end, end: i.end });
    return parts;
  });
}

/**
 * Working intervals in UTC per schedule-local date that can touch `range`:
 * the override rows of a date if any exist (both minutes null = unavailable
 * all day), else the rules of that weekday. Intervals of one date are merged;
 * dates stay separate, so each date's slot grid starts at its own intervals.
 */
export function workingDays(
  schedule: ScheduleInput,
  range: Interval,
): { date: string; intervals: Interval[] }[] {
  const overridesByDate = new Map<string, ScheduleOverrideInput[]>();
  for (const override of schedule.overrides) {
    const list = overridesByDate.get(override.date) ?? [];
    list.push(override);
    overridesByDate.set(override.date, list);
  }
  const first = addDays(localDate(range.start, schedule.timeZone), -1);
  const last = addDays(localDate(range.end, schedule.timeZone), 1);
  const days: { date: string; intervals: Interval[] }[] = [];
  for (let date = first; date <= last; date = addDays(date, 1)) {
    const overrides = overridesByDate.get(date);
    const minutes: { start: number; end: number }[] = overrides
      ? overrides.flatMap((o) =>
          o.startMinute === null || o.endMinute === null
            ? []
            : [{ start: o.startMinute, end: o.endMinute }],
        )
      : schedule.rules
          .filter((rule) => rule.weekday === weekdayOf(date))
          .map((rule) => ({ start: rule.startMinute, end: rule.endMinute }));
    const intervals = mergeIntervals(
      minutes.map(({ start, end }) => ({
        start: zonedTime(date, start, schedule.timeZone),
        end: zonedTime(date, end, schedule.timeZone),
      })),
    );
    if (intervals.length > 0) days.push({ date, intervals });
  }
  return days;
}

/** All working intervals of `workingDays`, merged also across local midnight. */
export function workingIntervals(
  schedule: ScheduleInput,
  range: Interval,
): Interval[] {
  return mergeIntervals(
    workingDays(schedule, range).flatMap((day) => day.intervals),
  );
}

function overlapsAny(candidate: Interval, busy: Interval[]): boolean {
  return busy.some((b) => candidate.start < b.end && b.start < candidate.end);
}

export interface ComputeSlotsInput {
  schedule: ScheduleInput;
  eventType: SlotEventType;
  busy: Interval[];
  /** Inclusive `YYYY-MM-DD` dates in `timeZone`. */
  from: string;
  to: string;
  /** Display time zone: grouping key of the result. */
  timeZone: string;
  now: number;
}

/**
 * Bookable slot starts (contract §5): candidates step from the start of each
 * schedule-local date's working intervals by `slotInterval ?? duration`, so a
 * date's grid never depends on the requested range. A slot may run past local
 * midnight when the next date's interval continues it seamlessly;
 * a slot is dropped when it (widened by its buffers) overlaps busy time,
 * starts before `now + minimum notice` or after `now + booking window`.
 * Only days with at least one slot appear in the result.
 */
export function computeSlots(input: ComputeSlotsInput): SlotsResult {
  const { eventType, timeZone, now } = input;
  const range = displayRange(input.from, input.to, timeZone);
  const duration = eventType.durationMinutes * MINUTE;
  const step =
    (eventType.slotIntervalMinutes ?? eventType.durationMinutes) * MINUTE;
  if (duration <= 0 || step <= 0) {
    throw new RangeError('duration and slot interval must be positive');
  }
  const earliest = now + eventType.minimumNoticeMinutes * MINUTE;
  const latest = now + eventType.bookingWindowDays * DAY;
  const before = eventType.bufferBeforeMinutes * MINUTE;
  const after = eventType.bufferAfterMinutes * MINUTE;
  const busy = mergeIntervals(input.busy);

  const days = workingDays(input.schedule, range);
  const continuous = mergeIntervals(days.flatMap((day) => day.intervals));
  const slots: Record<string, string[]> = {};
  for (const { intervals } of days) {
    for (const working of intervals) {
      const end =
        continuous.find(
          (c) => c.start <= working.start && working.start < c.end,
        )?.end ?? working.end;
      for (
        let s = working.start;
        s < working.end && s + duration <= end;
        s += step
      ) {
        if (s < range.start || s >= range.end) continue;
        if (s < earliest || s > latest) continue;
        if (
          overlapsAny({ start: s - before, end: s + duration + after }, busy)
        ) {
          continue;
        }
        const day = localDate(s, timeZone);
        (slots[day] ??= []).push(new Date(s).toISOString());
      }
    }
  }
  for (const [day, list] of Object.entries(slots)) {
    slots[day] = [...new Set(list)].sort();
  }
  return { timeZone, slots };
}

/** True when at least one candidate slot could survive notice and window. */
export function hasCandidateSlots(
  input: Omit<ComputeSlotsInput, 'busy'>,
): boolean {
  const result = computeSlots({ ...input, busy: [] });
  return Object.keys(result.slots).length > 0;
}
