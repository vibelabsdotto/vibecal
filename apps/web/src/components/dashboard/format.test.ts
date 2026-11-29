import { describe, expect, it } from "vitest";
import {
  fieldErrors,
  firstInvalidInterval,
  formatClock,
  formatTimeRange,
  joinDuration,
  localDateKey,
  nextInterval,
  orderedWeekdays,
  shiftDateKey,
  slugify,
  splitDuration,
  summarizeRules,
  timeOptions,
  toHHMM,
  toMinutes,
} from "./format";

const workweek = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start: "09:00", end: "17:00" }));

describe("clock helpers", () => {
  it("round-trips HH:MM including end of day", () => {
    expect(toMinutes("09:30")).toBe(570);
    expect(toHHMM(570)).toBe("09:30");
    expect(toHHMM(1440)).toBe("24:00");
    expect(toMinutes("24:00")).toBe(1440);
  });

  it("formats 12 and 24 h labels", () => {
    expect(formatClock(0, 24)).toBe("00:00");
    expect(formatClock(0, 12)).toBe("12:00 AM");
    expect(formatClock(13 * 60 + 15, 12)).toBe("1:15 PM");
    expect(formatClock(12 * 60, 12)).toBe("12:00 PM");
  });

  it("offers 15-minute steps for starts and ends", () => {
    const starts = timeOptions("start");
    const ends = timeOptions("end");
    expect(starts).toHaveLength(96);
    expect(starts.at(-1)).toBe(1425);
    expect(ends[0]).toBe(15);
    expect(ends.at(-1)).toBe(1440);
  });
});

describe("time zones", () => {
  it("groups instants by the local date of the host zone", () => {
    expect(localDateKey("2026-11-29T23:30:00Z", "Europe/Berlin")).toBe("2026-11-30");
    expect(localDateKey("2026-11-29T23:30:00Z", "America/New_York")).toBe("2026-11-29");
    expect(shiftDateKey("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("formats ranges in the host zone and format", () => {
    expect(formatTimeRange("2026-11-30T08:00:00Z", "2026-11-30T08:30:00Z", "Europe/Berlin", 24, "de")).toBe("09:00 – 09:30");
    expect(formatTimeRange("2026-11-30T14:00:00Z", "2026-11-30T14:30:00Z", "America/New_York", 12, "en")).toBe("9:00 AM – 9:30 AM");
  });
});

describe("schedule summary", () => {
  it("collapses consecutive days with the same hours", () => {
    expect(summarizeRules(workweek, "en", 24, 1)).toBe("Mon–Fri, 09:00–17:00");
    expect(summarizeRules(workweek, "de", 24, 1)).toBe("Mo–Fr, 09:00–17:00");
  });

  it("lists split hours and separate groups", () => {
    const rules = [
      { weekday: 1, start: "13:00", end: "17:00" },
      { weekday: 1, start: "09:00", end: "12:00" },
      { weekday: 3, start: "09:00", end: "12:00" },
      { weekday: 3, start: "13:00", end: "17:00" },
      { weekday: 6, start: "10:00", end: "14:00" },
    ];
    expect(summarizeRules(rules, "en", 12, 1)).toBe("Mon, Wed, 9:00 AM–12:00 PM, 1:00 PM–5:00 PM · Sat, 10:00 AM–2:00 PM");
  });

  it("is null without rules and respects a Sunday week start", () => {
    expect(summarizeRules([], "en", 24, 1)).toBeNull();
    expect(orderedWeekdays("en", 0, "short").map((day) => day.label)).toEqual(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
    expect(orderedWeekdays("de", 1, "long")[0]).toEqual({ weekday: 1, label: "Montag" });
  });
});

describe("intervals", () => {
  it("detects inverted and overlapping intervals", () => {
    expect(firstInvalidInterval([{ start: 540, end: 720 }, { start: 780, end: 1020 }])).toBe(-1);
    expect(firstInvalidInterval([{ start: 540, end: 540 }])).toBe(0);
    expect(firstInvalidInterval([{ start: 540, end: 720 }, { start: 700, end: 800 }])).toBe(1);
  });

  it("suggests the next interval after the last one", () => {
    expect(nextInterval([])).toEqual({ start: 540, end: 1020 });
    expect(nextInterval([{ start: 540, end: 720 }])).toEqual({ start: 780, end: 840 });
    expect(nextInterval([{ start: 540, end: 1440 }])).toBeNull();
  });
});

describe("misc", () => {
  it("slugifies titles", () => {
    expect(slugify("30 Minute Meeting")).toBe("30-minute-meeting");
    expect(slugify("  Kurzes Gespräch für Größe!  ")).toBe("kurzes-gesprach-fur-grosse");
    expect(slugify("---")).toBe("");
  });

  it("splits minimum notice into the largest exact unit", () => {
    expect(splitDuration(120)).toEqual({ value: 2, unit: "hours" });
    expect(splitDuration(2880)).toEqual({ value: 2, unit: "days" });
    expect(splitDuration(90)).toEqual({ value: 90, unit: "minutes" });
    expect(splitDuration(0)).toEqual({ value: 0, unit: "hours" });
    expect(joinDuration(3, "days")).toBe(4320);
  });

  it("reads the first message per field from API details", () => {
    expect(fieldErrors({ slug: ["slug must match"], "rules.0.start": ["bad"] })).toEqual({ slug: "slug must match", "rules.0.start": "bad" });
    expect(fieldErrors(undefined)).toEqual({});
  });
});
