"use client";

import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { defaultLocale, getDictionary, type Dictionary, type Locale } from "./index";

type I18nValue = { locale: Locale; t: Dictionary };

const I18nContext = createContext<I18nValue | null>(null);

/**
 * Provides the dictionary to client components. Nest it to switch locale for
 * a subtree (dashboard: user locale, public pages: resolved visitor locale).
 */
export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const value = useMemo(() => ({ locale, t: getDictionary(locale) }), [locale]);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** `{ locale, t }` of the nearest provider; German outside any provider. */
export function useI18n(): I18nValue {
  return useContext(I18nContext) ?? { locale: defaultLocale, t: getDictionary(defaultLocale) };
}
