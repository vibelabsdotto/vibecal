import assert from "node:assert/strict";
import { test } from "node:test";
import { UsageError } from "../lib/errors.mjs";
import { clearOverrides, mergeWeeklyRules, parseIntervals, scheduleBody, setOverrides, summarizeRules, weekdayChanges } from "../lib/hours.mjs";

const WORKWEEK = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start: "09:00", end: "17:00" }));

test("parseIntervals sorts, accepts off and 24:00, rejects bad input", () => {
  assert.deepEqual(parseIntervals("13:00-17:00,09:00-12:00", "mon"), [{ start: "09:00", end: "12:00" }, { start: "13:00", end: "17:00" }]);
  assert.deepEqual(parseIntervals("off", "sun"), []);
  assert.deepEqual(parseIntervals("18:00-24:00", "fri"), [{ start: "18:00", end: "24:00" }]);
  for (const bad of ["", "9-17", "09:00", "17:00-09:00", "09:00-12:00,11:00-13:00", "24:30-25:00", "09:00-10:00-11:00"]) {
    assert.throws(() => parseIntervals(bad, "mon"), UsageError, bad);
  }
  assert.throws(() => parseIntervals("09:00-12:00,11:00-13:00", "tue"), /--tue: intervals 09:00-12:00 and 11:00-13:00 overlap/);
});

test("set-hours merge changes only the given weekdays", () => {
  const changes = weekdayChanges({ mon: "08:00-12:00,13:00-16:00", fri: "off", sat: "10:00-14:00" });
  assert.deepEqual([...changes.keys()], [1, 5, 6]);
  assert.deepEqual(mergeWeeklyRules(WORKWEEK, changes), [
    { weekday: 1, start: "08:00", end: "12:00" },
    { weekday: 1, start: "13:00", end: "16:00" },
    { weekday: 2, start: "09:00", end: "17:00" },
    { weekday: 3, start: "09:00", end: "17:00" },
    { weekday: 4, start: "09:00", end: "17:00" },
    { weekday: 6, start: "10:00", end: "14:00" },
  ]);
  assert.deepEqual(mergeWeeklyRules(WORKWEEK, new Map()), WORKWEEK);
});

test("overrides replace whole dates and clear only the given dates", () => {
  const existing = [
    { date: "2026-12-24", start: "10:00", end: "12:00" },
    { date: "2026-12-31", start: null, end: null },
  ];
  const blocked = setOverrides(existing, ["2026-12-24", "2026-12-25"], null);
  assert.deepEqual(blocked, [
    { date: "2026-12-24", start: null, end: null },
    { date: "2026-12-25", start: null, end: null },
    { date: "2026-12-31", start: null, end: null },
  ]);
  const custom = setOverrides(existing, ["2026-12-31"], [{ start: "14:00", end: "16:00" }, { start: "09:00", end: "11:00" }].sort((a, b) => a.start.localeCompare(b.start)));
  assert.deepEqual(custom.filter((o) => o.date === "2026-12-31"), [{ date: "2026-12-31", start: "09:00", end: "11:00" }, { date: "2026-12-31", start: "14:00", end: "16:00" }]);
  assert.deepEqual(clearOverrides(blocked, ["2026-12-25"]).map((o) => o.date), ["2026-12-24", "2026-12-31"]);
});

test("scheduleBody is a full replacement without server fields", () => {
  const schedule = { id: "x", name: "W", timeZone: "Europe/Berlin", isDefault: true, rules: WORKWEEK, overrides: [], createdAt: "a", updatedAt: "b" };
  assert.deepEqual(Object.keys(scheduleBody(schedule)), ["name", "timeZone", "isDefault", "rules", "overrides"]);
  assert.equal(scheduleBody(schedule, { timeZone: "UTC" }).timeZone, "UTC");
});

test("summarizeRules groups consecutive equal weekdays", () => {
  assert.equal(summarizeRules(WORKWEEK), "Mon-Fri 09:00-17:00");
  assert.equal(summarizeRules([...WORKWEEK.slice(0, 4), { weekday: 6, start: "10:00", end: "12:00" }]), "Mon-Thu 09:00-17:00; Sat 10:00-12:00");
  assert.equal(summarizeRules([]), "no hours");
});
