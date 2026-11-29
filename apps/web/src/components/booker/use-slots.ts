"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/lib/api";
import type { SlotsResult } from "@/lib/types";
import { mergeSlots, splitRange, visibleRange, type DateKey, type MonthKey } from "./booker-utils";

export type SlotsEntry =
  | { status: "loading" }
  | { status: "ready"; slots: Record<DateKey, string[]> }
  | { status: "error"; error: ApiError };

const LOADING: SlotsEntry = { status: "loading" };
const EMPTY: SlotsEntry = { status: "ready", slots: {} };

type Options = {
  username: string;
  slug: string;
  rescheduleUid: string | null;
  /** Null until the visitor time zone is known (client only). */
  timeZone: string | null;
  today: DateKey | null;
  windowEnd: DateKey | null;
  /** Picks the month to show (and load) from what is cached so far. */
  pickMonth: (get: (month: MonthKey | null) => SlotsEntry) => MonthKey | null;
};

/**
 * Slots per visible month (contract §7 public slots endpoint), cached per
 * time zone and month. Ranges outside today … booking window resolve empty
 * without a request; longer ranges are split into ≤ 42-day requests.
 */
export function useSlots({ username, slug, rescheduleUid, timeZone, today, windowEnd, pickMonth }: Options) {
  const [entries, setEntries] = useState<Record<string, SlotsEntry>>({});
  const [version, setVersion] = useState(0);
  const settled = useRef(new Set<string>());

  const keyOf = useCallback((m: MonthKey) => `${version}|${timeZone}|${m}`, [version, timeZone]);

  const get = useCallback(
    (m: MonthKey | null): SlotsEntry => {
      if (!m || !timeZone || !today || !windowEnd) return LOADING;
      if (!visibleRange(m, today, windowEnd)) return EMPTY;
      return entries[keyOf(m)] ?? LOADING;
    },
    [entries, keyOf, timeZone, today, windowEnd],
  );

  const month = pickMonth(get);
  const range = month && today && windowEnd ? visibleRange(month, today, windowEnd) : null;
  const key = month ? keyOf(month) : null;
  const from = range?.from;
  const to = range?.to;

  useEffect(() => {
    if (!key || !from || !to || !timeZone || settled.current.has(key)) return;
    const controller = new AbortController();
    const path = `/v1/public/users/${encodeURIComponent(username)}/event-types/${encodeURIComponent(slug)}/slots`;
    Promise.all(
      splitRange({ from, to }).map((chunk) =>
        api<SlotsResult>(path, {
          query: { from: chunk.from, to: chunk.to, timeZone, rescheduleUid },
          signal: controller.signal,
        }),
      ),
    )
      .then((results) => {
        settled.current.add(key);
        setEntries((prev) => ({ ...prev, [key]: { status: "ready", slots: mergeSlots(results.map((result) => result.slots)) } }));
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        settled.current.add(key);
        const apiError = error instanceof ApiError ? error : new ApiError(0, "network_error", String(error));
        setEntries((prev) => ({ ...prev, [key]: { status: "error", error: apiError } }));
      });
    return () => controller.abort();
  }, [key, from, to, timeZone, username, slug, rescheduleUid]);

  /** Drops every cached month and refetches the visible one. */
  const reload = useCallback(() => {
    settled.current.clear();
    setVersion((v) => v + 1);
  }, []);

  return { get, reload, month };
}
