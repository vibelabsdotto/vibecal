import { describe, expect, it } from "vitest";
import { redactAnalyticsUrl, umamiBeforeSend } from "./analytics";

describe("analytics redaction", () => {
  it("removes booking uids from paths and the reschedule query", () => {
    expect(redactAnalyticsUrl("/booking/0TAZVx2zqDvNwLn7xpQFMPJKWopFM3tl")).toBe("/booking/_");
    expect(redactAnalyticsUrl("/booking/abc?lang=en")).toBe("/booking/_?lang=en");
    expect(redactAnalyticsUrl("/ada/30min?rescheduleUid=abc&lang=de")).toBe("/ada/30min?lang=de");
    expect(redactAnalyticsUrl("https://cal.example.com/booking/abc")).toBe("https://cal.example.com/booking/_");
  });

  it("keeps other URLs", () => {
    expect(redactAnalyticsUrl("/ada/30min")).toBe("/ada/30min");
    expect(redactAnalyticsUrl("/bookings?status=past")).toBe("/bookings?status=past");
    expect(redactAnalyticsUrl("https://www.google.com/")).toBe("https://www.google.com/");
    expect(redactAnalyticsUrl("")).toBe("");
  });

  it("redacts url and referrer of a Umami payload", () => {
    expect(
      umamiBeforeSend("event", {
        website: "id",
        url: "/booking/abc",
        referrer: "https://cal.example.com/ada/30min?rescheduleUid=abc",
        title: "Booking",
      }),
    ).toEqual({
      website: "id",
      url: "/booking/_",
      referrer: "https://cal.example.com/ada/30min",
      title: "Booking",
    });
  });
});
