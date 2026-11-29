/** Internal API origin (server only): the target of the /api rewrite. */
export function apiUrl(): string {
  return (process.env.API_URL || "http://localhost:3140").replace(/\/+$/, "");
}

/** Public web origin, e.g. for absolute booking links. */
export function webUrl(): string {
  const configured = process.env.NEXT_PUBLIC_WEB_URL;
  if (configured) return configured.replace(/\/+$/, "");
  if (typeof window !== "undefined") return window.location.origin;
  return "http://localhost:3040";
}

/** Optional legal links for the public footer. */
export const imprintUrl = process.env.NEXT_PUBLIC_IMPRINT_URL || null;
export const privacyUrl = process.env.NEXT_PUBLIC_PRIVACY_URL || null;

/** Umami is loaded only when both values are set. */
export const umami =
  process.env.NEXT_PUBLIC_UMAMI_SRC && process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID
    ? { src: process.env.NEXT_PUBLIC_UMAMI_SRC, websiteId: process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID }
    : null;

/** Cloudflare Turnstile on the booking form; enabled only when set (the API then needs TURNSTILE_SECRET_KEY). */
export const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || null;

export const GITHUB_URL = "https://github.com/vibelabsdotto/vibecal";
