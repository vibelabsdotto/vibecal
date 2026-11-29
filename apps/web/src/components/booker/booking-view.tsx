"use client";

import { CalendarCheck2, Check, ExternalLink, Mail, Video, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { CopyButton } from "@/components/copy-button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/client";
import { ApiError, api } from "@/lib/api";
import type { PublicBooking } from "@/lib/types";
import { cn } from "@/lib/utils";
import { formatLongDate, formatTimeRange, timeZoneOffset, withLang } from "./booker-utils";
import { PublicSurface } from "./public-surface";

/**
 * `/booking/[uid]`: confirmation and manage page. Times show in the
 * invitee's zone (toggle to the host's); Reschedule and Cancel only while
 * `canChange`.
 */
export function BookingView({ booking: initial, lang }: { booking: PublicBooking; lang?: string }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [booking, setBooking] = useState(initial);
  const [zone, setZone] = useState<"attendee" | "host">("attendee");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const tb = t.booker.booking;
  const cancelled = booking.status === "cancelled";
  const past = !cancelled && !booking.canChange;
  const timeZone = zone === "host" ? booking.host.timeZone : booking.attendee.timeZone;
  const hour12 = locale === "en";
  const differentZones = booking.host.timeZone !== booking.attendee.timeZone;
  const title = booking.eventType?.title ?? booking.title;
  const profileHref = withLang(`/${encodeURIComponent(booking.host.username)}`, lang);
  const rescheduleHref = booking.eventType
    ? withLang(
        `/${encodeURIComponent(booking.host.username)}/${encodeURIComponent(booking.eventType.slug)}?rescheduleUid=${encodeURIComponent(booking.uid)}`,
        lang,
      )
    : null;

  async function confirmCancel() {
    setCancelling(true);
    try {
      const updated = await api<PublicBooking>(`/v1/public/bookings/${encodeURIComponent(booking.uid)}/cancel`, {
        method: "POST",
        body: { reason: reason.trim() || undefined },
      });
      setBooking(updated);
      setCancelOpen(false);
      toast.add({ type: "success", title: t.booker.cancel.done });
      router.refresh();
    } catch (error) {
      toast.add({ type: "error", title: cancelErrorMessage(error) });
    } finally {
      setCancelling(false);
    }
  }

  function cancelErrorMessage(error: unknown): string {
    if (!(error instanceof ApiError)) return t.booker.errors.generic;
    if (error.status === 429) return t.booker.errors.rateLimited;
    if (error.code === "calendar_unavailable") return t.booker.errors.calendarUnavailable;
    if (error.status === 409) return t.booker.errors.conflict;
    if (error.code === "network_error") return t.booker.errors.network;
    return t.booker.errors.generic;
  }

  const heading = cancelled ? tb.cancelled : past ? tb.past : tb.scheduled;
  const description = cancelled ? tb.cancelledDescription : tb.scheduledDescription(booking.host.name);

  return (
    <PublicSurface>
      <div className="flex flex-col items-center gap-4 px-6 pt-10 pb-8 text-center sm:px-10">
        <div
          className={cn(
            "flex size-12 items-center justify-center rounded-full",
            cancelled
              ? "bg-destructive/10 text-destructive"
              : past
                ? "bg-muted text-muted-foreground"
                : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
          )}
        >
          {cancelled ? <X className="size-6" aria-hidden="true" /> : past ? <CalendarCheck2 className="size-6" aria-hidden="true" /> : <Check className="size-6" aria-hidden="true" />}
        </div>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-balance">{heading}</h1>
          <p className="text-sm text-muted-foreground text-pretty">{description}</p>
        </div>
      </div>

      <dl className="mx-6 grid grid-cols-1 gap-x-6 gap-y-5 border-t py-8 text-sm sm:mx-10 sm:grid-cols-[7rem_minmax(0,1fr)]">
        <Row label={tb.what}>
          <span className={cn("font-medium", cancelled && "line-through decoration-muted-foreground/60")}>{title}</span>
        </Row>
        <Row label={tb.when}>
          <div className="flex flex-col gap-1">
            <span className={cn("font-medium", cancelled && "line-through decoration-muted-foreground/60")}>
              {formatLongDate(booking.startTime, timeZone, locale)}
            </span>
            <span className={cn(cancelled && "line-through decoration-muted-foreground/60")}>
              {formatTimeRange(booking.startTime, booking.endTime, timeZone, locale, hour12)}
            </span>
            <span className="text-muted-foreground">
              {timeZone.replace(/_/g, " ")} ({timeZoneOffset(timeZone, new Date(booking.startTime))})
            </span>
            {differentZones && (
              <div role="group" aria-label={tb.showIn} className="mt-1 inline-flex w-fit rounded-lg bg-muted p-0.5">
                {(["attendee", "host"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={zone === option}
                    onClick={() => setZone(option)}
                    className={cn(
                      "h-6 rounded-md px-2 text-xs font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                      zone === option ? "bg-background text-foreground shadow-sm dark:bg-input/60" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {option === "attendee" ? tb.yourTime : tb.hostTime(booking.host.name)}
                  </button>
                ))}
              </div>
            )}
          </div>
        </Row>
        <Row label={tb.who}>
          <ul className="flex flex-col gap-3">
            <li className="flex flex-col">
              <span className="flex items-center gap-2 font-medium">
                {booking.host.name}
                <Badge variant="secondary">{tb.host}</Badge>
              </span>
            </li>
            <li className="flex flex-col">
              <span className="font-medium">{booking.attendee.name}</span>
              <span className="text-muted-foreground [overflow-wrap:anywhere]">{booking.attendee.email}</span>
            </li>
          </ul>
        </Row>
        <Row label={tb.where}>
          <div className="flex flex-col items-start gap-2">
            <span className="flex items-center gap-2">
              <Video className="size-4 text-muted-foreground" aria-hidden="true" />
              {t.booker.googleMeet}
            </span>
            {!cancelled &&
              (booking.meetUrl ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" nativeButton={false} render={<a href={booking.meetUrl} target="_blank" rel="noopener noreferrer" />}>
                    {tb.joinMeet}
                    <ExternalLink data-icon="inline-end" aria-hidden="true" />
                  </Button>
                  <CopyButton text={booking.meetUrl} label={tb.copyLink} />
                </div>
              ) : (
                <span className="text-muted-foreground">{tb.meetInInvitation}</span>
              ))}
          </div>
        </Row>
        {cancelled && booking.cancellationReason && (
          <Row label={tb.reason}>
            <p className="whitespace-pre-line [overflow-wrap:anywhere]">{booking.cancellationReason}</p>
          </Row>
        )}
      </dl>

      {!cancelled && !past && (
        <p className="mx-6 flex items-start gap-2 border-t py-5 text-sm text-muted-foreground sm:mx-10">
          <Mail className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span className="[overflow-wrap:anywhere]">{tb.invitationSent(booking.attendee.email)}</span>
        </p>
      )}

      {booking.canChange && !cancelled && (
        <div className="flex flex-col items-center justify-center gap-3 border-t px-6 py-6 text-sm sm:flex-row sm:px-10">
          <span className="text-muted-foreground">{tb.needChange}</span>
          <div className="flex gap-2">
            {rescheduleHref && (
              <Button variant="outline" nativeButton={false} render={<Link href={rescheduleHref} />}>
                {tb.reschedule}
              </Button>
            )}
            <Button variant="outline" onClick={() => setCancelOpen(true)}>
              {tb.cancel}
            </Button>
          </div>
        </div>
      )}

      <div className="flex justify-center border-t px-6 py-5 sm:rounded-b-2xl">
        <Button variant="link" size="sm" nativeButton={false} render={<Link href={profileHref} />}>
          {tb.bookAnother}
        </Button>
      </div>

      <AlertDialog open={cancelOpen} onOpenChange={(open) => !cancelling && setCancelOpen(open)}>
        <AlertDialogContent className="data-[size=default]:sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>{t.booker.cancel.title}</AlertDialogTitle>
            <AlertDialogDescription>{t.booker.cancel.description(booking.host.name)}</AlertDialogDescription>
          </AlertDialogHeader>
          <Field>
            <FieldLabel htmlFor="cancel-reason">{t.booker.cancel.reason}</FieldLabel>
            <Textarea
              id="cancel-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={t.booker.cancel.reasonPlaceholder}
              maxLength={2000}
              rows={3}
              disabled={cancelling}
            />
          </Field>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelling}>{t.booker.cancel.keep}</AlertDialogCancel>
            <Button variant="destructive" onClick={confirmCancel} disabled={cancelling}>
              {cancelling && <Spinner data-icon="inline-start" />}
              {cancelling ? t.booker.cancel.submitting : t.booker.cancel.confirm}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PublicSurface>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 sm:contents">
      <dt className="font-medium text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}
