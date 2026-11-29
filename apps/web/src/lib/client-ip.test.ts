import { describe, expect, it } from "vitest";
import { clientIpHeaders } from "./client-ip";

const incoming = new Headers({
  "x-forwarded-for": "198.51.100.1, 172.18.0.3",
  "cf-connecting-ip": "203.0.113.9",
  "x-real-ip": "203.0.113.50",
});

describe("clientIpHeaders", () => {
  it("forwards X-Forwarded-For unchanged by default", () => {
    expect(clientIpHeaders(incoming, undefined)).toEqual({ "x-forwarded-for": "198.51.100.1, 172.18.0.3" });
    expect(clientIpHeaders(incoming, "")).toEqual({ "x-forwarded-for": "198.51.100.1, 172.18.0.3" });
  });

  it("forwards only the configured header", () => {
    expect(clientIpHeaders(incoming, "CF-Connecting-IP")).toEqual({ "cf-connecting-ip": "203.0.113.9" });
    expect(clientIpHeaders(incoming, "x-real-ip")).toEqual({ "x-real-ip": "203.0.113.50" });
  });

  it("forwards nothing when the header is missing", () => {
    expect(clientIpHeaders(new Headers(), "cf-connecting-ip")).toEqual({});
    expect(clientIpHeaders(new Headers(), undefined)).toEqual({});
  });
});
