import { UsageError } from "./errors.mjs";

/** Flag names by API weekday (0 = Sunday … 6 = Saturday). */
export const WEEKDAY_FLAGS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];
const TIME = /^([01]\d|2[0-4]):([0-5]\d)$/;

function minutes(value, flag) {
  const match = TIME.exec(value);
  const total = match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
  if (!match || total > 1440) throw new UsageError(`--${flag}: "${value}" is not a time between 00:00 and 24:00.`);
  return total;
}

/**
 * Parses `09:00-12:00,13:00-17:00` (or `off`) into sorted, non-overlapping
 * `{start, end}` intervals. `flag` names the option in error messages.
 */
export function parseIntervals(value, flag) {
  const text = String(value ?? "").trim();
  if (text === "off") return [];
  if (!text) throw new UsageError(`--${flag} needs intervals like 09:00-17:00 or "off".`);
  const intervals = text.split(",").map((part) => {
    const [start, end, extra] = part.trim().split("-");
    if (!start || !end || extra !== undefined) throw new UsageError(`--${flag}: "${part}" must look like 09:00-17:00.`);
    const from = minutes(start, flag);
    const to = minutes(end, flag);
    if (from >= to) throw new UsageError(`--${flag}: ${part} ends before it starts.`);
    return { start, end, from, to };
  });
  intervals.sort((a, b) => a.from - b.from);
  for (let i = 1; i < intervals.length; i++) {
    if (intervals[i].from < intervals[i - 1].to) throw new UsageError(`--${flag}: intervals ${intervals[i - 1].start}-${intervals[i - 1].end} and ${intervals[i].start}-${intervals[i].end} overlap.`);
  }
  return intervals.map(({ start, end }) => ({ start, end }));
}

/** `{ weekday: intervals }` for every weekday flag that was given. */
export function weekdayChanges(flags) {
  const changes = new Map();
  WEEKDAY_FLAGS.forEach((flag, weekday) => {
    if (flags[flag] !== undefined) changes.set(weekday, parseIntervals(flags[flag], flag));
  });
  return changes;
}

const byTime = (a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0);

/** Replaces the rules of the changed weekdays only; all other weekdays stay as they are. */
export function mergeWeeklyRules(rules, changes) {
  const kept = rules.filter((rule) => !changes.has(rule.weekday)).map(({ weekday, start, end }) => ({ weekday, start, end }));
  const added = [...changes].flatMap(([weekday, intervals]) => intervals.map(({ start, end }) => ({ weekday, start, end })));
  return [...kept, ...added].sort((a, b) => a.weekday - b.weekday || byTime(a, b));
}

/** Replaces all override rows of `dates`. `intervals` null = unavailable all day. */
export function setOverrides(overrides, dates, intervals) {
  const set = new Set(dates);
  const kept = overrides.filter((o) => !set.has(o.date)).map(({ date, start, end }) => ({ date, start, end }));
  const added = dates.flatMap((date) => (intervals ? intervals.map(({ start, end }) => ({ date, start, end })) : [{ date, start: null, end: null }]));
  return [...kept, ...added].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : byTime({ start: a.start ?? "" }, { start: b.start ?? "" })));
}

/** Removes all override rows of `dates`. */
export function clearOverrides(overrides, dates) {
  const set = new Set(dates);
  return overrides.filter((o) => !set.has(o.date)).map(({ date, start, end }) => ({ date, start, end }));
}

/** Full-replace body for `PUT /schedules/:id`. */
export function scheduleBody(schedule, patch = {}) {
  return {
    name: schedule.name,
    timeZone: schedule.timeZone,
    isDefault: schedule.isDefault,
    rules: schedule.rules.map(({ weekday, start, end }) => ({ weekday, start, end })),
    overrides: schedule.overrides.map(({ date, start, end }) => ({ date, start, end })),
    ...patch,
  };
}

/** Intervals text of one weekday, e.g. `09:00-12:00, 13:00-17:00` or `off`. */
export function dayText(rules, weekday) {
  const own = rules.filter((r) => r.weekday === weekday).sort(byTime);
  return own.length ? own.map((r) => `${r.start}-${r.end}`).join(", ") : "off";
}

/** Compact weekly summary, Monday first: `Mon-Fri 09:00-17:00`. */
export function summarizeRules(rules) {
  const groups = [];
  for (const weekday of MONDAY_FIRST) {
    const text = dayText(rules, weekday);
    const last = groups.at(-1);
    if (last && last.text === text) last.to = weekday;
    else groups.push({ from: weekday, to: weekday, text });
  }
  const parts = groups.filter((g) => g.text !== "off").map((g) => `${LABELS[g.from]}${g.from === g.to ? "" : `-${LABELS[g.to]}`} ${g.text}`);
  return parts.length ? parts.join("; ") : "no hours";
}

/** Per-weekday rows, Monday first, for tables. */
export function weeklyRows(rules) {
  return MONDAY_FIRST.map((weekday) => ({ day: LABELS[weekday], hours: dayText(rules, weekday) }));
}
