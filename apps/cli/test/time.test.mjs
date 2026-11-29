import assert from "node:assert/strict";
import { test } from "node:test";
import { UsageError } from "../lib/errors.mjs";
import { addDays, assertTimeZone, formatRange, localDate, parseDay, parseInstant } from "../lib/time.mjs";

test("parseInstant: offsets pass through, local times use the zone (DST-correct)", () => {
  assert.equal(parseInstant("2026-12-01T10:00:00+01:00", "UTC"), "2026-12-01T09:00:00.000Z");
  assert.equal(parseInstant("2026-12-01T09:00:00Z", "Europe/Berlin"), "2026-12-01T09:00:00.000Z");
  assert.equal(parseInstant("2026-12-01T10:00", "Europe/Berlin"), "2026-12-01T09:00:00.000Z");
  assert.equal(parseInstant("2026-07-01T10:00", "Europe/Berlin"), "2026-07-01T08:00:00.000Z");
  assert.equal(parseInstant("2026-03-29T03:30", "Europe/Berlin"), "2026-03-29T01:30:00.000Z");
  assert.equal(parseInstant("2026-10-25T01:30", "Europe/Berlin"), "2026-10-24T23:30:00.000Z");
  assert.equal(parseInstant("2026-12-01T09:00", "America/New_York"), "2026-12-01T14:00:00.000Z");
  for (const bad of ["tomorrow 10am", "2026-12-01", "2026-02-30T10:00", "2026-12-01T25:00", "2026-12-01 10:00"]) {
    assert.throws(() => parseInstant(bad, "Europe/Berlin"), UsageError, bad);
  }
});

test("parseDay supports today, tomorrow, +N and real dates", () => {
  const now = new Date("2026-11-29T23:30:00Z");
  assert.equal(parseDay("today", "Europe/Berlin", "from", now), "2026-11-30");
  assert.equal(parseDay("today", "UTC", "from", now), "2026-11-29");
  assert.equal(parseDay("tomorrow", "UTC", "from", now), "2026-11-30");
  assert.equal(parseDay("+7", "UTC", "to", now), "2026-12-06");
  assert.equal(parseDay("2026-12-24", "UTC", "to", now), "2026-12-24");
  assert.throws(() => parseDay("2026-02-30", "UTC", "from", now), /--from must be a date/);
  assert.throws(() => parseDay("next week", "UTC", "from", now), /--from must be YYYY-MM-DD/);
});

test("formatting in the user time zone", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(localDate("2026-11-29T23:30:00Z", "Europe/Berlin"), "2026-11-30");
  assert.equal(formatRange("2026-12-01T09:00:00Z", "2026-12-01T09:30:00Z", "Europe/Berlin"), "2026-12-01 Tue 10:00-10:30");
  assert.equal(formatRange("2026-12-01T13:00:00Z", "2026-12-01T13:30:00Z", "UTC", 12), "2026-12-01 Tue 1:00 pm-1:30 pm");
  assert.equal(assertTimeZone("Asia/Tokyo"), "Asia/Tokyo");
  assert.throws(() => assertTimeZone("Mars/Base"), /Unknown time zone/);
});
