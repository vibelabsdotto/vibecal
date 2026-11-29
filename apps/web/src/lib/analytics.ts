/**
 * Umami must never receive booking uids: they are the only secret of a
 * booking's manage page (`/booking/<uid>`, `?rescheduleUid=<uid>`). The
 * Umami script calls `window[data-before-send]` for every payload, so the
 * redaction also covers client-side navigations.
 */
export const UMAMI_BEFORE_SEND = "vibecalUmamiBeforeSend";

const BASE = "https://redact.invalid";

/** `url` with `/booking/<uid>` replaced by `/booking/_` and `rescheduleUid` removed. */
export function redactAnalyticsUrl(url: string): string {
  if (!url) return url;
  let parsed: URL;
  try {
    parsed = new URL(url, BASE);
  } catch {
    return "";
  }
  parsed.pathname = parsed.pathname.replace(/^\/booking\/[^/]+/, "/booking/_");
  parsed.searchParams.delete("rescheduleUid");
  const absolute = /^[a-z][a-z0-9+.-]*:/i.test(url);
  return absolute ? parsed.toString() : `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

type UmamiPayload = Record<string, unknown> & { url?: unknown; referrer?: unknown };

/** Umami `data-before-send` hook. */
export function umamiBeforeSend(_type: string, payload: UmamiPayload): UmamiPayload {
  const redacted = { ...payload };
  if (typeof redacted.url === "string") redacted.url = redactAnalyticsUrl(redacted.url);
  if (typeof redacted.referrer === "string") redacted.referrer = redactAnalyticsUrl(redacted.referrer);
  return redacted;
}
