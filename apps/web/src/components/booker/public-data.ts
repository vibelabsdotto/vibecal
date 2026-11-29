import { notFound } from "next/navigation";
import { cache } from "react";
import { isLocale, type Locale } from "@/i18n";
import { ApiError, serverApi } from "@/lib/server-api";
import type { PublicBooking, PublicEventTypePage, PublicProfile } from "@/lib/types";

/** Server-side loaders of the public pages, deduplicated per request; 404 → `notFound()`. */
async function orNotFound<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
}

export const getPublicProfile = cache((username: string) =>
  orNotFound(() => serverApi<PublicProfile>(`/v1/public/users/${encodeURIComponent(username)}`)),
);

export const getPublicEventType = cache((username: string, slug: string) =>
  orNotFound(() =>
    serverApi<PublicEventTypePage>(`/v1/public/users/${encodeURIComponent(username)}/event-types/${encodeURIComponent(slug)}`),
  ),
);

export const getPublicBooking = cache((uid: string) =>
  orNotFound(() => serverApi<PublicBooking>(`/v1/public/bookings/${encodeURIComponent(uid)}`)),
);

/** The booking to reschedule, or null when it is unknown or can no longer change. */
export const getRescheduleBooking = cache(async (uid: string): Promise<PublicBooking | null> => {
  try {
    const booking = await serverApi<PublicBooking>(`/v1/public/bookings/${encodeURIComponent(uid)}`);
    return booking.canChange ? booking : null;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
});

/** First value of a search param. */
export function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** `?lang=` when it names a supported locale, so links can carry it on. */
export function langParam(value: string | string[] | undefined): Locale | undefined {
  const lang = firstParam(value);
  return isLocale(lang) ? lang : undefined;
}
