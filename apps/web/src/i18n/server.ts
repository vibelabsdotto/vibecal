import { headers } from "next/headers";
import { resolveLocale, type Locale } from "./index";

/**
 * Locale of the current request for server components:
 * `lang` (from `?lang=`) > Accept-Language > `fallback`.
 */
export async function getRequestLocale(options: { lang?: string | string[] | null; fallback?: string | null } = {}): Promise<Locale> {
  const incoming = await headers();
  return resolveLocale({ lang: options.lang, acceptLanguage: incoming.get("accept-language"), fallback: options.fallback });
}
