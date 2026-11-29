/**
 * Pure date, slot and formatting helpers of the public booker. Calendar days
 * are civil dates (`YYYY-MM-DD`) in the visitor's display time zone; slot
 * values are UTC ISO strings as returned by the API (contract §5).
 */

export type DateKey = string;
export type MonthKey = string;
export type DateRange = { from: DateKey; to: DateKey };

/** Maximum days per slots request (contract §5). */
export const MAX_RANGE_DAYS = 42;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function parseKey(key: DateKey): { year: number; month: number; day: number } {
  const [year, month, day] = key.split("-").map(Number);
  return { year, month, day };
}

function keyFromUtc(date: Date): DateKey {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** Civil date `key` plus `days` (may be negative). */
export function addDays(key: DateKey, days: number): DateKey {
  const { year, month, day } = parseKey(key);
  return keyFromUtc(new Date(Date.UTC(year, month - 1, day + days)));
}

/** Days from `from` to `to` (inclusive range length minus one). */
export function diffDays(from: DateKey, to: DateKey): number {
  const a = parseKey(from);
  const b = parseKey(to);
  return Math.round((Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86_400_000);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(key: DateKey): number {
  const { year, month, day } = parseKey(key);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function monthOf(key: DateKey): MonthKey {
  return key.slice(0, 7);
}

export function addMonths(month: MonthKey, months: number): MonthKey {
  const [year, m] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, m - 1 + months, 1));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;
}

export function monthStart(month: MonthKey): DateKey {
  return `${month}-01`;
}

export function monthEnd(month: MonthKey): DateKey {
  return addDays(monthStart(addMonths(month, 1)), -1);
}

/** Civil date of `instant` in `timeZone`. */
export function dateKeyInZone(instant: Date | string, timeZone: string): DateKey {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(
    typeof instant === "string" ? new Date(instant) : instant,
  );
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Local-midnight `Date` for a civil date, as used by the day picker. */
export function keyToLocalDate(key: DateKey): Date {
  const { year, month, day } = parseKey(key);
  return new Date(year, month - 1, day);
}

export function localDateToKey(date: Date): DateKey {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * The days of `month` that can be requested: not before `today`, not after
 * `windowEnd`. Null when the month lies completely outside.
 */
export function visibleRange(month: MonthKey, today: DateKey, windowEnd: DateKey): DateRange | null {
  const from = monthStart(month) < today ? today : monthStart(month);
  const to = monthEnd(month) > windowEnd ? windowEnd : monthEnd(month);
  return from <= to ? { from, to } : null;
}

/** Splits an inclusive range into chunks of at most `maxDays` days. */
export function splitRange(range: DateRange, maxDays = MAX_RANGE_DAYS): DateRange[] {
  const chunks: DateRange[] = [];
  let from = range.from;
  while (from <= range.to) {
    const end = addDays(from, maxDays - 1);
    const to = end < range.to ? end : range.to;
    chunks.push({ from, to });
    from = addDays(to, 1);
  }
  return chunks;
}

/** Merges slot maps of several range requests, keeping days sorted. */
export function mergeSlots(results: Record<DateKey, string[]>[]): Record<DateKey, string[]> {
  const merged: Record<DateKey, string[]> = {};
  for (const result of results) {
    for (const [day, slots] of Object.entries(result)) {
      merged[day] = [...(merged[day] ?? []), ...slots].sort();
    }
  }
  return merged;
}

/** Days with at least one slot, ascending. */
export function availableDays(slots: Record<DateKey, string[]>): DateKey[] {
  return Object.keys(slots)
    .filter((day) => (slots[day]?.length ?? 0) > 0)
    .sort();
}

/**
 * Weeks of a month grid starting on `weekStart` (0 = Sunday). Cells outside
 * the month are null so the grid keeps its columns.
 */
export function monthGrid(month: MonthKey, weekStart: number): (DateKey | null)[][] {
  const first = monthStart(month);
  const last = monthEnd(month);
  const lead = (weekdayOf(first) - weekStart + 7) % 7;
  const cells: (DateKey | null)[] = Array.from({ length: lead }, () => null);
  for (let day = first; day <= last; day = addDays(day, 1)) cells.push(day);
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (DateKey | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/**
 * First day of the week for a BCP 47 tag (0 = Sunday … 6 = Saturday), from
 * `Intl.Locale#getWeekInfo` where available, else Monday.
 */
export function weekStartForLocale(tag: string): number {
  try {
    const intlLocale = new Intl.Locale(tag) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    const info = intlLocale.getWeekInfo?.() ?? intlLocale.weekInfo;
    if (info && Number.isInteger(info.firstDay)) return info.firstDay % 7;
  } catch {
    return 1;
  }
  return 1;
}

/** Whether a locale writes times with AM/PM by default. */
export function prefersHour12(tag: string): boolean {
  try {
    return new Intl.DateTimeFormat(tag, { hour: "numeric" }).resolvedOptions().hour12 === true;
  } catch {
    return false;
  }
}

/** "09:00" or "9:00 AM" in `timeZone`. */
export function formatTime(iso: string, timeZone: string, locale: string, hour12: boolean): string {
  return new Intl.DateTimeFormat(locale, { timeZone, hour: hour12 ? "numeric" : "2-digit", minute: "2-digit", hour12 }).format(new Date(iso));
}

/** "10:00 – 10:30" in `timeZone`. */
export function formatTimeRange(startIso: string, endIso: string, timeZone: string, locale: string, hour12: boolean): string {
  return `${formatTime(startIso, timeZone, locale, hour12)} – ${formatTime(endIso, timeZone, locale, hour12)}`;
}

/** "Monday, 30 November 2026" for an instant in `timeZone`. */
export function formatLongDate(iso: string, timeZone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { timeZone, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
}

/** Weekday and day of a civil date, e.g. `{ weekday: "Tue", day: "01" }`. */
export function formatDayHeading(key: DateKey, locale: string): { weekday: string; day: string; long: string } {
  const date = new Date(`${key}T12:00:00Z`);
  return {
    weekday: new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "short" }).format(date),
    day: new Intl.DateTimeFormat(locale, { timeZone: "UTC", day: "2-digit" }).format(date),
    long: new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(date),
  };
}

/** "GMT+1", "GMT-5:30" or "GMT" for `timeZone` at `at`. */
export function timeZoneOffset(timeZone: string, at: Date = new Date()): string {
  try {
    const part = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "shortOffset" })
      .formatToParts(at)
      .find((p) => p.type === "timeZoneName");
    return part?.value ?? "GMT";
  } catch {
    return "GMT";
  }
}

/** "Europe/Berlin" → "Berlin", "America/Argentina/Buenos_Aires" → "Buenos Aires". */
export function timeZoneCity(timeZone: string): string {
  const city = timeZone.split("/").pop() ?? timeZone;
  return city.replace(/_/g, " ");
}

/** Supported IANA zones plus `extra` (e.g. the browser zone), sorted and unique. */
export function listTimeZones(extra: string[] = []): string[] {
  const supported = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  return [...new Set([...supported, ...extra, "UTC"])].sort((a, b) => a.localeCompare(b));
}

/** Hours and minutes of a duration: 90 → `{ hours: 1, minutes: 30 }`. */
export function splitDuration(totalMinutes: number): { hours: number; minutes: number } {
  return { hours: Math.floor(totalMinutes / 60), minutes: totalMinutes % 60 };
}

/** Plain-text excerpt of at most `max` characters, cut at a word boundary. */
export function excerpt(text: string, max = 140): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s.,;:!?-]+$/, "")}…`;
}

/** First letters of the first and last name: "Ada Lovelace" → "AL". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const letters = words.length === 1 ? [words[0][0]] : [words[0][0], words[words.length - 1][0]];
  return letters.join("").toUpperCase();
}

/** Field errors of a `bad_request` response: `details` is `{ field: string[] }`. */
export function fieldErrors(details: unknown): Record<string, string> {
  if (!details || typeof details !== "object" || Array.isArray(details)) return {};
  const errors: Record<string, string> = {};
  for (const [field, messages] of Object.entries(details as Record<string, unknown>)) {
    if (Array.isArray(messages) && typeof messages[0] === "string") errors[field] = messages[0];
    else if (typeof messages === "string") errors[field] = messages;
  }
  return errors;
}

/** Appends `?lang=` to an internal href when the page was opened with one. */
export function withLang(href: string, lang: string | null | undefined): string {
  if (!lang) return href;
  const [path, query = ""] = href.split("?");
  const params = new URLSearchParams(query);
  params.set("lang", lang);
  return `${path}?${params.toString()}`;
}
