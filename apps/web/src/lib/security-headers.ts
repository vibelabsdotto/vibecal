import { RESERVED_SEGMENTS } from "./routes";

type Header = { key: string; value: string };
type HeaderRule = { source: string; headers: Header[] };

const escape = (segment: string) => segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const reservedExceptBooking = RESERVED_SEGMENTS.filter((s) => s !== "booking").map(escape).join("|");

const BASE: Header[] = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];
const DENY: Header[] = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
];
const EMBEDDABLE: Header[] = [{ key: "Content-Security-Policy", value: "frame-ancestors *" }];

/**
 * Contract §2: every route is DENY-framed except the public booking pages
 * (`/[username]`, `/[username]/[slug]`, `/booking/[uid]`), which may be
 * iframed. Next applies all matching rules, so DENY rules must never match a
 * public page; `security-headers.test.ts` pins this against Next's matcher.
 */
export function securityHeaders(): HeaderRule[] {
  const user = `:user((?!(?:${reservedExceptBooking}|booking)(?:/|$))[^/]+)`;
  return [
    { source: "/:path*", headers: BASE },
    { source: "/", headers: DENY },
    { source: `/:first(${reservedExceptBooking})`, headers: DENY },
    { source: `/:first(${reservedExceptBooking})/:rest+`, headers: DENY },
    { source: "/booking", headers: DENY },
    { source: "/booking/:uid/:rest+", headers: DENY },
    { source: `/${user}/:slug/:rest+`, headers: DENY },
    { source: `/${user}`, headers: EMBEDDABLE },
    { source: `/${user}/:slug`, headers: EMBEDDABLE },
    { source: "/booking/:uid", headers: EMBEDDABLE },
  ];
}
