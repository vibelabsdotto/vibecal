import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { isPublicBookingPath } from "./routes";
import { securityHeaders } from "./security-headers";

type Matcher = (pathname: string) => false | object;
const require = createRequire(import.meta.url);
const { getPathMatch } = require("next/dist/shared/lib/router/utils/path-match") as {
  getPathMatch: (source: string, options: object) => Matcher;
};

/** Headers Next would send for `pathname`: all matching rules, later keys win. */
function headersFor(pathname: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rule of securityHeaders()) {
    const match = getPathMatch(rule.source, { strict: true, removeUnnamedParams: true, sensitive: false });
    if (match(pathname)) for (const header of rule.headers) result[header.key] = header.value;
  }
  return result;
}

const publicPaths = ["/max", "/max/30min", "/max-mustermann/intro-call", "/booking/abcDEF123_-xyz", "/bookingfan", "/settings-fan/x"];
const appPaths = [
  "/",
  "/sign-in",
  "/sign-up",
  "/bookings",
  "/event-types",
  "/event-types/123",
  "/availability",
  "/availability/abc",
  "/settings",
  "/admin",
  "/api/health",
  "/api/v1/me",
  "/_next/static/chunk.js",
  "/booking",
  "/booking/uid/extra",
  "/max/30min/extra",
];

describe("security headers", () => {
  it.each(publicPaths)("%s may be framed", (pathname) => {
    const headers = headersFor(pathname);
    expect(headers["X-Frame-Options"]).toBeUndefined();
    expect(headers["Content-Security-Policy"]).toBe("frame-ancestors *");
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
  });

  it.each(appPaths)("%s is never framed", (pathname) => {
    const headers = headersFor(pathname);
    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(headers["Content-Security-Policy"]).toBe("frame-ancestors 'none'");
  });

  it("agrees with isPublicBookingPath", () => {
    for (const pathname of [...publicPaths, ...appPaths]) {
      expect(isPublicBookingPath(pathname)).toBe(publicPaths.includes(pathname));
    }
  });
});
