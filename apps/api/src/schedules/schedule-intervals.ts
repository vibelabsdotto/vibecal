import { badRequest } from '../common/api-error';
import { parseTime } from '../common/time';

export interface RuleInterval {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

export interface OverrideInterval {
  date: string;
  startMinute: number | null;
  endMinute: number | null;
}

type FieldErrors = Record<string, string[]>;

function addError(errors: FieldErrors, path: string, message: string): void {
  (errors[path] ??= []).push(message);
}

/**
 * Converts DTO-validated `HH:MM` rules and overrides into minutes and checks
 * the cross-field rules of contract §4/§7: start < end, no overlapping
 * intervals per weekday or date, and an override date is either a single
 * all-day "unavailable" row or one or more intervals. Throws `bad_request`
 * with `{ "rules.1.end": [...] }` style details.
 */
export function normalizeScheduleIntervals(input: {
  rules: { weekday: number; start: string; end: string }[];
  overrides: { date: string; start?: string | null; end?: string | null }[];
}): { rules: RuleInterval[]; overrides: OverrideInterval[] } {
  const errors: FieldErrors = {};

  const rules = input.rules.map((rule, index) => {
    const startMinute = parseTime(rule.start) ?? 0;
    const endMinute = parseTime(rule.end) ?? 0;
    if (startMinute >= endMinute) {
      addError(errors, `rules.${index}.end`, 'end must be after start');
    }
    return { weekday: rule.weekday, startMinute, endMinute, index };
  });
  for (let weekday = 0; weekday <= 6; weekday++) {
    reportOverlaps(
      rules.filter((r) => r.weekday === weekday && r.startMinute < r.endMinute),
      (index) =>
        addError(
          errors,
          `rules.${index}`,
          'interval overlaps another interval on the same weekday',
        ),
    );
  }

  const overrides = input.overrides.map((override, index) => {
    const start = override.start ?? null;
    const end = override.end ?? null;
    if ((start === null) !== (end === null)) {
      addError(
        errors,
        `overrides.${index}`,
        'start and end must both be set, or both be null for an unavailable day',
      );
    }
    const startMinute = start === null ? null : (parseTime(start) ?? 0);
    const endMinute = end === null ? null : (parseTime(end) ?? 0);
    if (
      startMinute !== null &&
      endMinute !== null &&
      startMinute >= endMinute
    ) {
      addError(errors, `overrides.${index}.end`, 'end must be after start');
    }
    return { date: override.date, startMinute, endMinute, index };
  });
  const byDate = new Map<string, typeof overrides>();
  for (const override of overrides) {
    const list = byDate.get(override.date) ?? [];
    list.push(override);
    byDate.set(override.date, list);
  }
  for (const list of byDate.values()) {
    const unavailable = list.filter(
      (o) => o.startMinute === null && o.endMinute === null,
    );
    if (unavailable.length > 0 && list.length > 1) {
      for (const o of list) {
        addError(
          errors,
          `overrides.${o.index}`,
          'a date is either unavailable (one row) or has hours, not both',
        );
      }
      continue;
    }
    reportOverlaps(
      list.flatMap((o) =>
        o.startMinute !== null &&
        o.endMinute !== null &&
        o.startMinute < o.endMinute
          ? [
              {
                startMinute: o.startMinute,
                endMinute: o.endMinute,
                index: o.index,
              },
            ]
          : [],
      ),
      (index) =>
        addError(
          errors,
          `overrides.${index}`,
          'interval overlaps another interval on the same date',
        ),
    );
  }

  if (Object.keys(errors).length > 0) {
    throw badRequest('Validation failed', errors);
  }
  return {
    rules: rules
      .map(({ weekday, startMinute, endMinute }) => ({
        weekday,
        startMinute,
        endMinute,
      }))
      .sort(compareRules),
    overrides: overrides
      .map(({ date, startMinute, endMinute }) => ({
        date,
        startMinute,
        endMinute,
      }))
      .sort(compareOverrides),
  };
}

function reportOverlaps(
  intervals: { startMinute: number; endMinute: number; index: number }[],
  report: (index: number) => void,
): void {
  const sorted = [...intervals].sort((a, b) => a.startMinute - b.startMinute);
  for (let i = 1; i < sorted.length; i++) {
    const latestEnd = Math.max(
      ...sorted.slice(0, i).map((interval) => interval.endMinute),
    );
    if (sorted[i].startMinute < latestEnd) report(sorted[i].index);
  }
}

export function compareRules(a: RuleInterval, b: RuleInterval): number {
  return a.weekday - b.weekday || a.startMinute - b.startMinute;
}

export function compareOverrides(
  a: OverrideInterval,
  b: OverrideInterval,
): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return (a.startMinute ?? -1) - (b.startMinute ?? -1);
}
