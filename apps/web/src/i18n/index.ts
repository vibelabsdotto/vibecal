import { booker as deBooker } from "./de/booker";
import { common as deCommon } from "./de/common";
import { dashboard as deDashboard } from "./de/dashboard";
import { booker as enBooker } from "./en/booker";
import { common as enCommon } from "./en/common";
import { dashboard as enDashboard } from "./en/dashboard";

export const locales = ["de", "en"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "de";

/** All UI strings of one locale, split by area: `t.common`, `t.dashboard`, `t.booker`. */
export type Dictionary = {
  common: typeof deCommon;
  dashboard: typeof deDashboard;
  booker: typeof deBooker;
};

const dictionaries: Record<Locale, Dictionary> = {
  de: { common: deCommon, dashboard: deDashboard, booker: deBooker },
  en: { common: enCommon, dashboard: enDashboard, booker: enBooker },
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (locales as readonly string[]).includes(value);
}

export function getDictionary(locale: Locale): Dictionary {
  return dictionaries[locale];
}

/**
 * Best supported locale from an Accept-Language header, honouring q-values
 * and primary subtags ("en-GB" → "en"). Null when nothing matches.
 */
export function localeFromAcceptLanguage(header: string | null | undefined): Locale | null {
  if (!header) return null;
  const ranked = header
    .split(",")
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      const quality = q ? Number(q.slice(2)) : 1;
      return { tag: tag.toLowerCase(), quality: Number.isFinite(quality) ? quality : 0, index };
    })
    .filter((entry) => entry.tag && entry.quality > 0)
    .sort((a, b) => b.quality - a.quality || a.index - b.index);
  for (const { tag } of ranked) {
    const primary = tag.split("-")[0];
    if (isLocale(primary)) return primary;
  }
  return null;
}

/**
 * Locale resolution for public pages (contract §8):
 * `?lang=` > Accept-Language > fallback (host locale, else `de`).
 */
export function resolveLocale(input: {
  lang?: string | string[] | null;
  acceptLanguage?: string | null;
  fallback?: string | null;
}): Locale {
  const lang = Array.isArray(input.lang) ? input.lang[0] : input.lang;
  if (isLocale(lang)) return lang;
  const fromHeader = localeFromAcceptLanguage(input.acceptLanguage);
  if (fromHeader) return fromHeader;
  return isLocale(input.fallback) ? input.fallback : defaultLocale;
}
