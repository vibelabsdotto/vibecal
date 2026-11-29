import type { Locale, ScheduleRule } from "@/lib/types";

export type TimeFormat = 12 | 24;

const intlLocale = (locale: Locale) => (locale === "de" ? "de-DE" : "en-US");

/** "HH:MM" → minutes since midnight ("24:00" → 1440). */
export function toMinutes(value: string): number {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

/** Minutes since midnight → "HH:MM" (1440 → "24:00"). */
export function toHHMM(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** Label of a wall-clock time: "09:00" (24 h) or "9:00 AM" (12 h). 1440 is end of day. */
export function formatClock(minutes: number, timeFormat: TimeFormat): string {
  if (timeFormat === 24) return toHHMM(minutes);
  const hours24 = Math.floor(minutes / 60) % 24;
  const suffix = hours24 < 12 ? "AM" : "PM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(minutes % 60).padStart(2, "0")} ${suffix}`;
}

/** Selectable times of a day in `step` minutes. Starts 00:00…23:45, ends 00:15…24:00. */
export function timeOptions(kind: "start" | "end", step = 15): number[] {
  const first = kind === "start" ? 0 : step;
  const last = kind === "start" ? 1440 - step : 1440;
  const values: number[] = [];
  for (let minute = first; minute <= last; minute += step) values.push(minute);
  return values;
}

/** Local calendar date ("YYYY-MM-DD") of an instant in a time zone. */
export function localDateKey(iso: string | Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(
    typeof iso === "string" ? new Date(iso) : iso,
  );
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Time of an instant in a time zone, honouring 12/24 h. */
export function formatTime(iso: string, timeZone: string, timeFormat: TimeFormat, locale: Locale): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone,
    hour: timeFormat === 12 ? "numeric" : "2-digit",
    minute: "2-digit",
    hourCycle: timeFormat === 12 ? "h12" : "h23",
  }).format(new Date(iso));
}

/** "09:00 – 09:30" in a time zone. */
export function formatTimeRange(startIso: string, endIso: string, timeZone: string, timeFormat: TimeFormat, locale: Locale): string {
  return `${formatTime(startIso, timeZone, timeFormat, locale)} – ${formatTime(endIso, timeZone, timeFormat, locale)}`;
}

/** Calendar date key → Date at noon UTC, safe for formatting the weekday and day. */
function dateFromKey(key: string): Date {
  return new Date(`${key}T12:00:00Z`);
}

/** Date key moved by whole days ("2026-12-31" + 1 → "2027-01-01"). */
export function shiftDateKey(key: string, days: number): string {
  const date = dateFromKey(key);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Day heading such as "Montag, 30. November" (year added when not the current one). */
export function formatDayHeading(key: string, locale: Locale, todayKey: string): string {
  const sameYear = key.slice(0, 4) === todayKey.slice(0, 4);
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(dateFromKey(key));
}

/** Short date such as "30. Nov. 2026" for a date key. */
export function formatDateKey(key: string, locale: Locale): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(
    dateFromKey(key),
  );
}

/** Date and time of an instant, e.g. for token "created" columns. */
export function formatDateTime(iso: string, locale: Locale, timeFormat: TimeFormat, timeZone?: string): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: timeFormat === 12 ? "numeric" : "2-digit",
    minute: "2-digit",
    hourCycle: timeFormat === 12 ? "h12" : "h23",
  }).format(new Date(iso));
}

/** Weekdays (0 = Sunday) in display order for a week start, with localized names. */
export function orderedWeekdays(locale: Locale, weekStart: number, width: "long" | "short" = "long"): { weekday: number; label: string }[] {
  const format = new Intl.DateTimeFormat(intlLocale(locale), { timeZone: "UTC", weekday: width });
  return Array.from({ length: 7 }, (_, index) => {
    const weekday = (index + weekStart) % 7;
    // 2026-11-29 is a Sunday.
    return { weekday, label: format.format(new Date(Date.UTC(2026, 10, 29 + weekday, 12))) };
  });
}

/**
 * Human summary of weekly rules: days with identical hours are grouped and
 * consecutive days collapse to a range ("Mon–Fri, 9:00–17:00"). Null when no rules.
 */
export function summarizeRules(rules: ScheduleRule[], locale: Locale, timeFormat: TimeFormat, weekStart: number): string | null {
  if (rules.length === 0) return null;
  const days = orderedWeekdays(locale, weekStart, "short");
  const hoursOf = (weekday: number) =>
    rules
      .filter((rule) => rule.weekday === weekday)
      .sort((a, b) => toMinutes(a.start) - toMinutes(b.start))
      .map((rule) => `${formatClock(toMinutes(rule.start), timeFormat)}–${formatClock(toMinutes(rule.end), timeFormat)}`)
      .join(", ");
  const groups = new Map<string, number[]>();
  days.forEach((day, position) => {
    const hours = hoursOf(day.weekday);
    if (!hours) return;
    groups.set(hours, [...(groups.get(hours) ?? []), position]);
  });
  const parts: string[] = [];
  for (const [hours, positions] of groups) {
    const ranges: string[] = [];
    let start = positions[0];
    let previous = positions[0];
    for (const position of [...positions.slice(1), Number.NaN]) {
      if (position === previous + 1) {
        previous = position;
        continue;
      }
      const label = (p: number) => days[p].label.replace(/\.$/, "");
      ranges.push(start === previous ? label(start) : previous === start + 1 ? `${label(start)}, ${label(previous)}` : `${label(start)}–${label(previous)}`);
      start = position;
      previous = position;
    }
    parts.push(`${ranges.join(", ")}, ${hours}`);
  }
  return parts.join(" · ");
}

/** URL slug from a title: lowercase `[a-z0-9]` words joined by "-", max 60 chars. */
export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/ß/g, "ss")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type DurationUnit = "minutes" | "hours" | "days";
const UNIT_MINUTES: Record<DurationUnit, number> = { minutes: 1, hours: 60, days: 1440 };

/** Largest unit that expresses `minutes` exactly (0 stays in hours). */
export function splitDuration(minutes: number): { value: number; unit: DurationUnit } {
  if (minutes === 0) return { value: 0, unit: "hours" };
  if (minutes % 1440 === 0) return { value: minutes / 1440, unit: "days" };
  if (minutes % 60 === 0) return { value: minutes / 60, unit: "hours" };
  return { value: minutes, unit: "minutes" };
}

export function joinDuration(value: number, unit: DurationUnit): number {
  return Math.round(value * UNIT_MINUTES[unit]);
}

export type Interval = { start: number; end: number };

/** Index of the first interval that is empty/inverted or overlaps an earlier one, else -1. */
export function firstInvalidInterval(intervals: Interval[]): number {
  for (let index = 0; index < intervals.length; index += 1) {
    const current = intervals[index];
    if (current.start >= current.end) return index;
    for (let other = 0; other < index; other += 1) {
      if (current.start < intervals[other].end && intervals[other].start < current.end) return index;
    }
  }
  return -1;
}

/** A sensible next interval after the existing ones of a day (one hour after the last end). */
export function nextInterval(intervals: Interval[]): Interval | null {
  const lastEnd = intervals.reduce((max, interval) => Math.max(max, interval.end), 0);
  if (intervals.length === 0) return { start: 9 * 60, end: 17 * 60 };
  const start = Math.min(lastEnd + 60, 1440 - 60);
  if (start < lastEnd) return null;
  return { start, end: Math.min(start + 60, 1440) };
}

/** First field message per path from an API `details` object (`{ "title": ["…"] }`). */
export function fieldErrors(details: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!details || typeof details !== "object") return result;
  for (const [key, value] of Object.entries(details as Record<string, unknown>)) {
    if (Array.isArray(value) && typeof value[0] === "string") result[key] = value[0];
    else if (typeof value === "string") result[key] = value;
  }
  return result;
}

/** All IANA time zones of the runtime (fallback: a short list). */
export function allTimeZones(): string[] {
  const supported = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  const zones = supported.length ? [...supported] : ["Europe/Berlin", "Europe/London", "America/New_York", "America/Los_Angeles", "Asia/Tokyo"];
  if (!zones.includes("UTC")) zones.push("UTC");
  return zones;
}

/** Current UTC offset label of a time zone, e.g. "GMT+1". */
export function timeZoneOffset(timeZone: string, at = new Date()): string {
  try {
    const part = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "shortOffset" })
      .formatToParts(at)
      .find((entry) => entry.type === "timeZoneName");
    return part?.value ?? "";
  } catch {
    return "";
  }
}
