import { UsageError } from "./errors.mjs";

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_DATETIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;
const HAS_OFFSET = /(?:[zZ]|[+-]\d{2}:?\d{2})$/;
const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const formatters = new Map();
function formatter(timeZone) {
  if (!formatters.has(timeZone)) {
    formatters.set(timeZone, new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }));
  }
  return formatters.get(timeZone);
}

/** Throws a usage error unless `timeZone` is a known IANA name. */
export function assertTimeZone(timeZone) {
  try {
    formatter(timeZone);
  } catch {
    throw new UsageError(`Unknown time zone: ${timeZone}. Use an IANA name like Europe/Berlin.`);
  }
  return timeZone;
}

/** Wall-clock fields of `date` in `timeZone`. */
function wallClock(date, timeZone) {
  const parts = Object.fromEntries(formatter(timeZone).formatToParts(date).map((p) => [p.type, p.value]));
  return { year: +parts.year, month: +parts.month, day: +parts.day, hour: +parts.hour, minute: +parts.minute, second: +parts.second };
}

const pad = (n) => String(n).padStart(2, "0");

/** `YYYY-MM-DD` of `date` in `timeZone`. */
export function localDate(date, timeZone) {
  const w = wallClock(new Date(date), timeZone);
  return `${w.year}-${pad(w.month)}-${pad(w.day)}`;
}

/** `HH:MM` (24 h) or `h:MM am` (12 h) of `date` in `timeZone`. */
export function localTime(date, timeZone, timeFormat = 24) {
  const { hour, minute } = wallClock(new Date(date), timeZone);
  if (timeFormat === 12) return `${hour % 12 || 12}:${pad(minute)} ${hour < 12 ? "am" : "pm"}`;
  return `${pad(hour)}:${pad(minute)}`;
}

/** Short weekday name of a `YYYY-MM-DD` date. */
export function weekdayOf(day) {
  const [, y, m, d] = DATE.exec(day);
  return WEEKDAY_NAMES[new Date(Date.UTC(+y, +m - 1, +d)).getUTCDay()];
}

/** `YYYY-MM-DD` plus `days`. */
export function addDays(day, days) {
  const [, y, m, d] = DATE.exec(day);
  return new Date(Date.UTC(+y, +m - 1, +d + days)).toISOString().slice(0, 10);
}

/** `YYYY-MM-DD` validated as a real calendar date. */
export function assertDate(value, flag = "date") {
  const match = DATE.exec(value ?? "");
  if (!match || new Date(Date.UTC(+match[1], +match[2] - 1, +match[3])).toISOString().slice(0, 10) !== value) {
    throw new UsageError(`--${flag} must be a date like 2026-12-24 (got "${value}").`);
  }
  return value;
}

/** Day expression `YYYY-MM-DD`, `today`, `tomorrow` or `+N` (days from today), in `timeZone`. */
export function parseDay(value, timeZone, flag, now = new Date()) {
  const today = localDate(now, timeZone);
  if (value === "today") return today;
  if (value === "tomorrow") return addDays(today, 1);
  if (/^\+\d{1,3}$/.test(value)) return addDays(today, Number(value.slice(1)));
  if (DATE.test(value)) return assertDate(value, flag);
  throw new UsageError(`--${flag} must be YYYY-MM-DD, today, tomorrow or +N (got "${value}").`);
}

/**
 * UTC instant of a wall-clock time in `timeZone`, DST-correct: an ambiguous
 * time (fall back) takes the first occurrence, a skipped time (spring
 * forward) moves forward by the gap.
 */
export function zonedToUtc({ year, month, day, hour, minute, second = 0 }, timeZone) {
  const target = Date.UTC(year, month - 1, day, hour, minute, second);
  const offsetAt = (instant) => {
    const w = wallClock(new Date(instant), timeZone);
    return Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second) - instant;
  };
  const DAY = 86_400_000;
  const candidates = [target - offsetAt(target - DAY), target - offsetAt(target + DAY)];
  const exact = candidates.filter((instant) => instant + offsetAt(instant) === target);
  return new Date(exact.length ? Math.min(...exact) : Math.max(...candidates));
}

/**
 * A booking start: ISO-8601 with offset (`2026-12-01T09:00:00Z`, `…+01:00`) or a
 * local `YYYY-MM-DDTHH:MM` interpreted in `timeZone`. Returns a UTC ISO string.
 */
export function parseInstant(value, timeZone, flag = "start") {
  const local = LOCAL_DATETIME.exec(value ?? "");
  if (local) {
    const [, year, month, day, hour, minute, second] = local.map(Number);
    assertDate(value.slice(0, 10), flag);
    if (hour > 23 || minute > 59 || (second ?? 0) > 59) throw new UsageError(`--${flag} has an invalid time: ${value}`);
    return zonedToUtc({ year, month, day, hour, minute, second: second || 0 }, timeZone).toISOString();
  }
  if (HAS_OFFSET.test(value ?? "") && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  throw new UsageError(`--${flag} must be ISO-8601 like 2026-12-01T10:00:00+01:00, or local YYYY-MM-DDTHH:MM in the time zone (got "${value}").`);
}

/** `2026-11-30 Mon 10:00-10:30` in `timeZone`. */
export function formatRange(start, end, timeZone, timeFormat = 24) {
  const day = localDate(start, timeZone);
  const endDay = localDate(end, timeZone);
  const endText = endDay === day ? localTime(end, timeZone, timeFormat) : `${endDay} ${localTime(end, timeZone, timeFormat)}`;
  return `${day} ${weekdayOf(day)} ${localTime(start, timeZone, timeFormat)}-${endText}`;
}
