import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  availableDays,
  dateKeyInZone,
  diffDays,
  excerpt,
  fieldErrors,
  formatTime,
  initials,
  mergeSlots,
  monthEnd,
  monthGrid,
  prefersHour12,
  splitRange,
  timeZoneCity,
  timeZoneOffset,
  visibleRange,
  weekStartForLocale,
  withLang,
} from "./booker-utils";

describe("civil date math", () => {
  it("adds days and months across boundaries", () => {
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(monthEnd("2026-02")).toBe("2026-02-28");
    expect(diffDays("2026-03-28", "2026-03-30")).toBe(2);
  });

  it("finds the civil date of an instant in a time zone", () => {
    expect(dateKeyInZone("2026-11-29T23:30:00Z", "Europe/Berlin")).toBe("2026-11-30");
    expect(dateKeyInZone("2026-11-30T03:00:00Z", "America/New_York")).toBe("2026-11-29");
  });
});

describe("month grid", () => {
  it("starts weeks on Monday and pads with nulls", () => {
    const weeks = monthGrid("2026-11", 1);
    expect(weeks[0]).toEqual([null, null, null, null, null, null, "2026-11-01"]);
    expect(weeks.at(-1)).toEqual(["2026-11-30", null, null, null, null, null, null]);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
  });

  it("starts weeks on Sunday", () => {
    const weeks = monthGrid("2026-11", 0);
    expect(weeks[0][0]).toBe("2026-11-01");
    expect(weeks).toHaveLength(5);
  });
});

describe("slot ranges", () => {
  it("clips a month to today and the booking window", () => {
    expect(visibleRange("2026-11", "2026-11-29", "2027-01-28")).toEqual({ from: "2026-11-29", to: "2026-11-30" });
    expect(visibleRange("2027-01", "2026-11-29", "2027-01-28")).toEqual({ from: "2027-01-01", to: "2027-01-28" });
    expect(visibleRange("2027-02", "2026-11-29", "2027-01-28")).toBeNull();
    expect(visibleRange("2026-10", "2026-11-29", "2027-01-28")).toBeNull();
  });

  it("splits ranges into chunks of at most 42 days", () => {
    expect(splitRange({ from: "2026-12-01", to: "2026-12-31" })).toEqual([{ from: "2026-12-01", to: "2026-12-31" }]);
    const chunks = splitRange({ from: "2026-01-01", to: "2026-03-31" });
    expect(chunks).toEqual([
      { from: "2026-01-01", to: "2026-02-11" },
      { from: "2026-02-12", to: "2026-03-25" },
      { from: "2026-03-26", to: "2026-03-31" },
    ]);
    expect(chunks.every((c) => diffDays(c.from, c.to) < 42)).toBe(true);
  });

  it("merges slot maps and lists available days", () => {
    const merged = mergeSlots([
      { "2026-12-01": ["2026-12-01T10:00:00Z"], "2026-12-02": [] },
      { "2026-12-01": ["2026-12-01T09:00:00Z"], "2026-12-03": ["2026-12-03T09:00:00Z"] },
    ]);
    expect(merged["2026-12-01"]).toEqual(["2026-12-01T09:00:00Z", "2026-12-01T10:00:00Z"]);
    expect(availableDays(merged)).toEqual(["2026-12-01", "2026-12-03"]);
  });
});

describe("locale defaults", () => {
  it("derives week start and clock style", () => {
    expect(weekStartForLocale("de-DE")).toBe(1);
    expect(weekStartForLocale("en-US")).toBe(0);
    expect(weekStartForLocale("en-GB")).toBe(1);
    expect(prefersHour12("en-US")).toBe(true);
    expect(prefersHour12("de")).toBe(false);
  });
});

describe("formatting", () => {
  it("formats slot times in the display time zone", () => {
    expect(formatTime("2026-12-01T09:00:00Z", "Europe/Berlin", "de", false)).toBe("10:00");
    expect(formatTime("2026-12-01T08:00:00Z", "Europe/Berlin", "de", false)).toBe("09:00");
    expect(formatTime("2026-12-01T09:00:00Z", "America/New_York", "en", true).replace(/\s/g, " ")).toBe("4:00 AM");
  });

  it("labels time zones", () => {
    expect(timeZoneOffset("Europe/Berlin", new Date("2026-12-01T00:00:00Z"))).toBe("GMT+1");
    expect(timeZoneOffset("Asia/Kolkata", new Date("2026-12-01T00:00:00Z"))).toBe("GMT+5:30");
    expect(timeZoneCity("America/Argentina/Buenos_Aires")).toBe("Buenos Aires");
  });

  it("builds excerpts, initials and lang links", () => {
    expect(excerpt("Short text")).toBe("Short text");
    expect(excerpt("word ".repeat(60), 20)).toBe("word word word word…");
    expect(initials("Ada King Lovelace")).toBe("AL");
    expect(initials("max")).toBe("M");
    expect(initials("  ")).toBe("?");
    expect(withLang("/max/30min", "en")).toBe("/max/30min?lang=en");
    expect(withLang("/max/30min?rescheduleUid=abc", "en")).toBe("/max/30min?rescheduleUid=abc&lang=en");
    expect(withLang("/max", null)).toBe("/max");
  });

  it("reads validation details", () => {
    expect(fieldErrors({ email: ["email must be an email"], name: "required" })).toEqual({ email: "email must be an email", name: "required" });
    expect(fieldErrors(null)).toEqual({});
    expect(fieldErrors(["x"])).toEqual({});
  });
});
