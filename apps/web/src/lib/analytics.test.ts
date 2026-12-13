import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createPageTracker, publicPages } from "./analytics";

const request = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () =>
  Response.json({ deviceId: "ignored", sessionId: "ignored" }),
);
const pages = ["/example", "/other"];

beforeEach(() => {
  vi.stubGlobal("fetch", request);
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("top", globalThis);
  vi.stubGlobal("location", new URL("https://example.test/example"));
  vi.stubGlobal("document", { referrer: "https://example.test/booking/private", title: "Private" });
  vi.stubGlobal("navigator", {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  request.mockClear();
});

it("keeps all existing routes disabled even with a client ID", async () => {
  expect(publicPages).toEqual([]);
  const visit = createPageTracker("mock", publicPages);
  for (const path of ["/", "/sign-in", "/sign-up", "/ada", "/ada/meeting", "/booking/uid",
    "/settings", "/availability", "/bookings", "/event-types/123", "/admin", "/unknown"]) {
    location.pathname = path;
    await visit(path);
  }
  expect(request).not.toHaveBeenCalled();
});

it("sends only one manual view per approved navigation through the real SDK", async () => {
  const visit = createPageTracker("mock", pages);
  await Promise.all([visit("/example"), visit("/example")]);
  await visit("/example");
  for (const path of ["/other", "/booking/private", "/example"]) {
    location.pathname = path;
    await visit(path);
  }
  expect(request).toHaveBeenCalledTimes(3);
  for (const [index, [url, init]] of request.mock.calls.entries()) {
    expect(url).toBe("https://openpanel.vibelabs.to/api/track");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({
      "openpanel-client-id": "mock",
      "openpanel-sdk-name": "web",
      "openpanel-sdk-version": expect.any(String),
      "Content-Type": "application/json",
    });
    expect(JSON.parse(String(init.body))).toEqual({
      type: "track",
      payload: { name: "screen_view", properties: { __path: ["/example", "/other", "/example"][index] } },
    });
  }
});

it("blocks missing configuration, stale navigations, embedded pages, queries and opt-outs", async () => {
  await createPageTracker("", pages)("/example");
  const visit = createPageTracker("mock", pages);
  await Promise.all([visit("/example"), visit("/booking/private")]);
  for (const suffix of ["?rescheduleUid=private", "#private", "/private"]) {
    vi.stubGlobal("location", new URL("https://example.test/example" + suffix));
    await createPageTracker("mock", pages)("/example");
  }
  vi.stubGlobal("location", new URL("https://example.test/example"));
  for (const preference of [{ doNotTrack: "1" }, { globalPrivacyControl: true }]) {
    vi.stubGlobal("navigator", preference);
    await createPageTracker("mock", pages)("/example");
  }
  vi.stubGlobal("navigator", {});
  vi.stubGlobal("top", {});
  await createPageTracker("mock", pages)("/example");
  expect(request).not.toHaveBeenCalled();
});
