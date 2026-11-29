/**
 * First path segments owned by the app. Everything else at `/<segment>` is a
 * public booking page (`/[username]`, `/[username]/[slug]`). Mirrors the
 * reserved usernames of contract §3.
 */
export const RESERVED_SEGMENTS = [
  "api",
  "booking",
  "sign-in",
  "sign-up",
  "settings",
  "bookings",
  "event-types",
  "availability",
  "_next",
  "static",
  "public",
  "health",
  "admin",
  "login",
  "logout",
  "v1",
  "favicon.ico",
  "robots.txt",
  "sitemap.xml",
] as const;

/** True for `/[username]`, `/[username]/[slug]` and `/booking/[uid]`. */
export function isPublicBookingPath(pathname: string): boolean {
  const segments = pathname.split("/").filter(Boolean);
  if (segments[0] === "booking") return segments.length === 2;
  if (segments.length < 1 || segments.length > 2) return false;
  return !(RESERVED_SEGMENTS as readonly string[]).includes(segments[0]);
}
