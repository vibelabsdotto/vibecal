"use client";

import { CalendarCheck, CalendarX, History, TriangleAlert, Video, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldLabel } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/i18n/client";
import { api } from "@/lib/api";
import type { Booking, Paginated, User } from "@/lib/types";
import { ConfirmDialog } from "../confirm-dialog";
import { formatDayHeading, formatTimeRange, localDateKey, shiftDateKey } from "../format";
import { LoadError } from "../load-error";
import { toastError, toastSuccess } from "../notify";

type Tab = "upcoming" | "past" | "cancelled";
const TABS: Tab[] = ["upcoming", "past", "cancelled"];
const PAGE_SIZE = 25;

/** Bookings page body: status tabs, day-grouped list, cursor paging and host cancel. */
export function BookingsView({ user }: { user: User }) {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>("upcoming");
  return (
    <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)} className="gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TabsList>
          {TABS.map((value) => (
            <TabsTrigger key={value} value={value} className="px-3">
              {t.dashboard.bookings.tabs[value]}
            </TabsTrigger>
          ))}
        </TabsList>
        <p className="text-xs text-muted-foreground">{t.dashboard.bookings.timesIn(user.timeZone)}</p>
      </div>
      {TABS.map((value) => (
        <TabsContent key={value} value={value}>
          <BookingList status={value} user={user} />
        </TabsContent>
      ))}
    </Tabs>
  );
}

type ListState = { phase: "loading" | "ready" | "error"; items: Booking[]; nextCursor: string | null; loadingMore: boolean };

function BookingList({ status, user }: { status: Tab; user: User }) {
  const { t, locale } = useI18n();
  const [state, setState] = useState<ListState>({ phase: "loading", items: [], nextCursor: null, loadingMore: false });
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);
  const [reason, setReason] = useState("");

  const [attempt, setAttempt] = useState(0);

  const fetchPage = useCallback(
    (cursor: string | null, signal?: AbortSignal) => api<Paginated<Booking>>("/v1/bookings", { query: { status, limit: PAGE_SIZE, cursor }, signal }),
    [status],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchPage(null, controller.signal).then(
      (page) => setState({ phase: "ready", items: page.items, nextCursor: page.nextCursor, loadingMore: false }),
      (error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState((current) => ({ ...current, phase: "error" }));
      },
    );
    return () => controller.abort();
  }, [fetchPage, attempt]);

  function retry() {
    setState((current) => ({ ...current, phase: "loading" }));
    setAttempt((current) => current + 1);
  }

  async function loadMore() {
    if (!state.nextCursor || state.loadingMore) return;
    setState((current) => ({ ...current, loadingMore: true }));
    try {
      const page = await fetchPage(state.nextCursor);
      setState((current) => ({ phase: "ready", items: [...current.items, ...page.items], nextCursor: page.nextCursor, loadingMore: false }));
    } catch (error) {
      setState((current) => ({ ...current, loadingMore: false }));
      toastError(error, t);
    }
  }

  async function cancelBooking(): Promise<boolean> {
    if (!cancelTarget) return false;
    try {
      await api<Booking>(`/v1/bookings/${encodeURIComponent(cancelTarget.id)}/cancel`, {
        method: "POST",
        body: reason.trim() ? { reason: reason.trim() } : {},
      });
      setState((current) => ({ ...current, items: current.items.filter((item) => item.id !== cancelTarget.id) }));
      toastSuccess(t.dashboard.bookings.cancelDialog.success);
      return true;
    } catch (error) {
      toastError(error, t);
      return false;
    }
  }

  const todayKey = localDateKey(new Date(), user.timeZone);
  const tomorrowKey = shiftDateKey(todayKey, 1);
  const groups = useMemo(() => {
    const byDay = new Map<string, Booking[]>();
    for (const booking of state.items) {
      const key = localDateKey(booking.startTime, user.timeZone);
      byDay.set(key, [...(byDay.get(key) ?? []), booking]);
    }
    return [...byDay.entries()];
  }, [state.items, user.timeZone]);

  if (state.phase === "loading") return <ListSkeleton />;
  if (state.phase === "error") return <LoadError onRetry={retry} />;
  if (state.items.length === 0) return <EmptyBookings status={status} />;

  const dayLabel = (key: string) => {
    const date = formatDayHeading(key, locale, todayKey);
    if (key === todayKey) return `${t.dashboard.bookings.today} · ${date}`;
    if (key === tomorrowKey) return `${t.dashboard.bookings.tomorrow} · ${date}`;
    return date;
  };

  return (
    <div className="flex flex-col gap-6">
      {groups.map(([key, bookings]) => (
        <section key={key} aria-labelledby={`day-${status}-${key}`} className="flex flex-col gap-2">
          <h2 id={`day-${status}-${key}`} className="text-sm font-medium text-muted-foreground">{dayLabel(key)}</h2>
          <ul className="divide-y rounded-xl bg-card ring-1 ring-foreground/10">
            {bookings.map((booking) => (
              <BookingRow
                key={booking.id}
                booking={booking}
                user={user}
                status={status}
                onCancel={() => {
                  setReason("");
                  setCancelTarget(booking);
                }}
              />
            ))}
          </ul>
        </section>
      ))}
      {state.nextCursor && (
        <div className="flex justify-center">
          <Button type="button" variant="outline" onClick={loadMore} disabled={state.loadingMore} aria-busy={state.loadingMore}>
            {state.loadingMore && <Spinner data-icon="inline-start" />}
            {t.dashboard.shared.loadMore}
          </Button>
        </div>
      )}
      <ConfirmDialog
        open={cancelTarget !== null}
        onOpenChange={(open) => !open && setCancelTarget(null)}
        title={t.dashboard.bookings.cancelDialog.title}
        description={cancelTarget ? t.dashboard.bookings.cancelDialog.description(cancelTarget.eventType?.title ?? cancelTarget.title, cancelTarget.attendee.name) : ""}
        confirmLabel={t.dashboard.bookings.cancelDialog.confirm}
        cancelLabel={t.dashboard.bookings.cancelDialog.keep}
        onConfirm={cancelBooking}
      >
        <Field>
          <FieldLabel htmlFor="cancel-reason">{t.dashboard.bookings.cancelDialog.reason}</FieldLabel>
          <Textarea
            id="cancel-reason"
            value={reason}
            maxLength={2000}
            placeholder={t.dashboard.bookings.cancelDialog.reasonPlaceholder}
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
      </ConfirmDialog>
    </div>
  );
}

function BookingRow({ booking, user, status, onCancel }: { booking: Booking; user: User; status: Tab; onCancel: () => void }) {
  const { t, locale } = useI18n();
  const canCancel = status === "upcoming" && booking.status === "accepted";
  const showMeet = status === "upcoming" && booking.status === "accepted" && booking.meetUrl;
  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:gap-6">
      <div className="shrink-0 text-sm font-medium tabular-nums sm:w-40">
        <time dateTime={booking.startTime} className={booking.status === "cancelled" ? "line-through decoration-muted-foreground" : undefined}>
          {formatTimeRange(booking.startTime, booking.endTime, user.timeZone, user.timeFormat, locale)}
        </time>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium break-words">{booking.title}</p>
          {booking.rescheduleCount > 0 && <Badge variant="secondary">{t.dashboard.bookings.rescheduled(booking.rescheduleCount)}</Badge>}
          {booking.status === "cancelled" && booking.cancelledBy && (
            <Badge variant="outline">{booking.cancelledBy === "host" ? t.dashboard.bookings.cancelledByHost : t.dashboard.bookings.cancelledByAttendee}</Badge>
          )}
        </div>
        <p className="text-sm break-words text-muted-foreground">
          {booking.attendee.name} · <a className="underline-offset-3 hover:text-foreground hover:underline" href={`mailto:${booking.attendee.email}`}>{booking.attendee.email}</a>
        </p>
        {booking.notes && (
          <p className="mt-1 text-sm whitespace-pre-line break-words">
            <span className="sr-only">{t.dashboard.bookings.notes}: </span>
            {booking.notes}
          </p>
        )}
        {booking.status === "cancelled" && booking.cancellationReason && (
          <p className="mt-1 text-sm break-words text-muted-foreground">
            {t.dashboard.bookings.reason}: {booking.cancellationReason}
          </p>
        )}
        {booking.googleSyncPending && (
          <p className="mt-1 flex items-start gap-1.5 text-sm text-destructive">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            {t.dashboard.bookings.googleSyncPending}
          </p>
        )}
      </div>
      {(showMeet || canCancel) && (
        <div className="flex shrink-0 flex-wrap gap-2">
          {showMeet && (
            <Button size="sm" variant="outline" nativeButton={false} render={<a href={booking.meetUrl ?? undefined} target="_blank" rel="noreferrer" />}>
              <Video data-icon="inline-start" />
              {t.dashboard.bookings.join}
            </Button>
          )}
          {canCancel && (
            <Button size="sm" variant="ghost" onClick={onCancel} aria-label={`${t.dashboard.bookings.cancel}: ${booking.title}, ${booking.attendee.name}`}>
              <X data-icon="inline-start" />
              {t.dashboard.bookings.cancel}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

function EmptyBookings({ status }: { status: Tab }) {
  const { t } = useI18n();
  const copy = t.dashboard.bookings.empty[status];
  const Icon = status === "upcoming" ? CalendarCheck : status === "past" ? History : CalendarX;
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon"><Icon /></EmptyMedia>
        <EmptyTitle>{copy.title}</EmptyTitle>
        <EmptyDescription>{copy.description}</EmptyDescription>
      </EmptyHeader>
      {status === "upcoming" && (
        <EmptyContent>
          <Button variant="outline" nativeButton={false} render={<Link href="/event-types" />}>{t.dashboard.bookings.empty.action}</Button>
        </EmptyContent>
      )}
    </Empty>
  );
}

function ListSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-hidden="true">
      <Skeleton className="h-4 w-40" />
      <div className="divide-y rounded-xl ring-1 ring-foreground/10">
        {[0, 1, 2].map((index) => (
          <div key={index} className="flex flex-col gap-2 p-4 sm:flex-row sm:gap-6">
            <Skeleton className="h-4 w-28" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-3 w-64 max-w-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
