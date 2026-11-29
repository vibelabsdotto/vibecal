"use client";

import { useSyncExternalStore } from "react";
import type { Locale } from "@/i18n";
import { prefersHour12, weekStartForLocale } from "./booker-utils";

export type BrowserEnv = {
  /** IANA zone of the visitor's device. */
  timeZone: string;
  /** BCP 47 tag for Intl: the browser language when it matches the page locale, else the page locale. */
  intlLocale: string;
  hour12: boolean;
  /** 0 = Sunday … 6 = Saturday. */
  weekStart: number;
  /** Epoch ms when the page was first rendered on the client; "today" is derived from it. */
  now: number;
};

const cache = new Map<Locale, BrowserEnv>();

function readEnv(locale: Locale): BrowserEnv {
  const cached = cache.get(locale);
  if (cached) return cached;
  const language = navigator.language || locale;
  const intlLocale = language.toLowerCase().split("-")[0] === locale ? language : locale;
  const env: BrowserEnv = {
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    intlLocale,
    hour12: prefersHour12(intlLocale),
    weekStart: weekStartForLocale(intlLocale),
    now: Date.now(),
  };
  cache.set(locale, env);
  return env;
}

function subscribe(): () => void {
  return () => {};
}

/** Visitor time zone, Intl locale and calendar defaults; null during server render. */
export function useBrowserEnv(locale: Locale): BrowserEnv | null {
  return useSyncExternalStore(subscribe, () => readEnv(locale), () => null);
}

const DESKTOP_QUERY = "(min-width: 1024px)";

function subscribeDesktop(onChange: () => void): () => void {
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** True from 1024 px: the three-column booker. */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribeDesktop, () => window.matchMedia(DESKTOP_QUERY).matches, () => false);
}
