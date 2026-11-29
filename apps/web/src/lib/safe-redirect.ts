export const DEFAULT_REDIRECT = "/bookings";

const PLACEHOLDER_ORIGIN = "https://vibecal.invalid";

/**
 * Post-auth redirect target: only a same-origin path is accepted. The value
 * is resolved against `origin` and must stay on it, start with `/` and
 * contain no backslash (browsers treat `/\host` like `//host`). Returns the
 * normalized path, query and hash, or `DEFAULT_REDIRECT`.
 */
export function safeRedirect(value: string | null, origin = PLACEHOLDER_ORIGIN): string {
  if (!value || !value.startsWith("/") || value.includes("\\")) return DEFAULT_REDIRECT;
  let url: URL;
  try {
    url = new URL(value, origin);
  } catch {
    return DEFAULT_REDIRECT;
  }
  if (url.origin !== new URL(origin).origin) return DEFAULT_REDIRECT;
  return `${url.pathname}${url.search}${url.hash}`;
}
