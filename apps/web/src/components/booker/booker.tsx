"use client";

import { ArrowLeft, CalendarClock, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/client";
import { ApiError, api } from "@/lib/api";
import type { PublicBooking, PublicEventTypePage, PublicHost } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BookingForm, type BookingDetails, type BookingFieldErrors } from "./booking-form";
import {
  addDays,
  addMonths,
  availableDays,
  dateKeyInZone,
  fieldErrors,
  formatDayHeading,
  formatLongDate,
  formatTime,
  formatTimeRange,
  monthOf,
  withLang,
  type DateKey,
  type MonthKey,
} from "./booker-utils";
import { EventMeta } from "./event-meta";
import { MonthCalendar } from "./month-calendar";
import { UnavailableNote } from "./profile-view";
import { PublicSurface } from "./public-surface";
import { TimeSlots } from "./time-slots";
import { useBrowserEnv, useIsDesktop } from "./use-browser-env";
import { useSlots, type SlotsEntry } from "./use-slots";

export type RescheduleInfo = { uid: string; startTime: string; name: string; email: string; timeZone: string };

type Props = {
  host: PublicHost;
  eventType: PublicEventTypePage["eventType"];
  lang?: string;
  reschedule: RescheduleInfo | null;
  rescheduleInvalid: boolean;
};

/** Months to look ahead for the first month with free slots on first load. */
const AUTO_ADVANCE_MONTHS = 13;

/**
 * Until the visitor navigates, show the first month (from the current one)
 * that is still loading, failed or has slots; fall back to the current month
 * when the whole booking window is empty.
 */
function firstMonthWithSlots(get: (month: MonthKey) => SlotsEntry, minMonth: MonthKey | null, maxMonth: MonthKey | null): MonthKey | null {
  if (!minMonth || !maxMonth) return null;
  let candidate = minMonth;
  for (let i = 0; i < AUTO_ADVANCE_MONTHS && candidate <= maxMonth; i++) {
    const entry = get(candidate);
    if (entry.status !== "ready" || availableDays(entry.slots).length > 0) return candidate;
    candidate = addMonths(candidate, 1);
  }
  return minMonth;
}

/**
 * `/[username]/[slug]`: the Cal.com-style booker. Desktop (≥ 1024 px) shows
 * meta | calendar | slots, then meta | form; smaller screens walk through
 * date → time → form steps with a sticky header.
 */
export function Booker({ host, eventType, lang, reschedule, rescheduleInvalid }: Props) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const env = useBrowserEnv(locale);
  const isDesktop = useIsDesktop();

  const [timeZoneChoice, setTimeZoneChoice] = useState<string | null>(null);
  const [hour12Choice, setHour12Choice] = useState<boolean | null>(null);
  const [monthChoice, setMonthChoice] = useState<MonthKey | null>(null);
  const [selectedDate, setSelectedDate] = useState<DateKey | null>(null);
  const [mobileStep, setMobileStep] = useState<"date" | "time">("date");
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [details, setDetails] = useState<BookingDetails>({
    name: reschedule?.name ?? "",
    email: reschedule?.email ?? "",
    notes: "",
    website: "",
  });
  const [errors, setErrors] = useState<BookingFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaNonce, setCaptchaNonce] = useState(0);
  const topRef = useRef<HTMLDivElement>(null);

  const timeZone = timeZoneChoice ?? (env ? (reschedule?.timeZone ?? env.timeZone) : null);
  const intlLocale = env?.intlLocale ?? locale;
  const hour12 = hour12Choice ?? env?.hour12 ?? locale === "en";
  const weekStart = env?.weekStart ?? 1;
  const today = env && timeZone ? dateKeyInZone(new Date(env.now), timeZone) : null;
  const windowEnd = today ? addDays(today, eventType.bookingWindowDays) : null;
  const minMonth = today ? monthOf(today) : null;
  const maxMonth = windowEnd ? monthOf(windowEnd) : null;

  const slots = useSlots({
    username: host.username,
    slug: eventType.slug,
    rescheduleUid: reschedule?.uid ?? null,
    timeZone: host.available ? timeZone : null,
    today,
    windowEnd,
    pickMonth: (get) => monthChoice ?? firstMonthWithSlots(get, minMonth, maxMonth),
  });
  const month = slots.month;

  const entry = slots.get(month);
  const monthSlots = useMemo(() => (entry.status === "ready" ? entry.slots : {}), [entry]);
  const days = useMemo(() => availableDays(monthSlots), [monthSlots]);
  const daySet = useMemo(() => new Set(days), [days]);
  const loading = entry.status === "loading";

  const activeDate =
    selectedDate && month && monthOf(selectedDate) === month ? selectedDate : isDesktop ? (days[0] ?? null) : null;
  const daySlots = activeDate ? (monthSlots[activeDate] ?? []) : [];
  const formOpen = selectedSlot !== null;
  const showTimes = isDesktop || mobileStep === "time";

  function changeMonth(next: MonthKey) {
    setMonthChoice(next);
    setSelectedDate(null);
  }

  function scrollTop() {
    if (!isDesktop) topRef.current?.scrollIntoView({ block: "start" });
  }

  function selectDay(day: DateKey) {
    setSelectedDate(day);
    setMobileStep("time");
    scrollTop();
  }

  function selectSlot(slot: string) {
    setSelectedSlot(slot);
    setErrors({});
    setFormError(null);
    scrollTop();
  }

  function backFromForm() {
    setSelectedSlot(null);
    if (activeDate) setSelectedDate(activeDate);
    setMobileStep("time");
  }

  async function submit() {
    if (!selectedSlot || !timeZone) return;
    setSubmitting(true);
    setErrors({});
    setFormError(null);
    try {
      const booking = await api<PublicBooking>("/v1/public/bookings", {
        method: "POST",
        body: {
          username: host.username,
          slug: eventType.slug,
          start: selectedSlot,
          name: details.name.trim(),
          email: details.email.trim(),
          notes: details.notes.trim() || undefined,
          timeZone,
          locale,
          rescheduleUid: reschedule?.uid,
          website: details.website || undefined,
          turnstileToken: captchaToken ?? undefined,
        },
      });
      router.push(withLang(`/booking/${encodeURIComponent(booking.uid)}`, lang));
    } catch (error) {
      setSubmitting(false);
      setCaptchaToken(null);
      setCaptchaNonce((nonce) => nonce + 1);
      handleSubmitError(error);
    }
  }

  function handleSubmitError(error: unknown) {
    if (!(error instanceof ApiError)) {
      setFormError(t.booker.errors.generic);
      return;
    }
    if (error.code === "slot_unavailable") {
      toast.add({ type: "error", title: t.booker.errors.slotTaken, description: t.booker.errors.slotTakenHint });
      slots.reload();
      backFromForm();
      return;
    }
    if (error.code === "bad_request") {
      const fields = fieldErrors(error.details);
      const mapped: BookingFieldErrors = {};
      if (fields.name) mapped.name = t.booker.form.invalidName;
      if (fields.email) mapped.email = t.booker.form.invalidEmail;
      if (fields.notes) mapped.notes = t.booker.form.invalidNotes;
      if (Object.keys(mapped).length > 0) setErrors(mapped);
      else setFormError(t.booker.errors.generic);
      return;
    }
    setFormError(messageFor(error));
  }

  function messageFor(error: ApiError): string {
    if (error.code === "booking_limit") return t.booker.errors.bookingLimit;
    if (error.code === "captcha_failed") return t.booker.errors.captchaFailed;
    if (error.status === 429) return t.booker.errors.rateLimited;
    if (error.code === "calendar_unavailable" || error.code === "calendar_not_connected") return t.booker.errors.calendarUnavailable;
    if (error.status === 404) return t.booker.errors.notFound;
    if (error.status === 409) return t.booker.errors.conflict;
    if (error.code === "network_error") return t.booker.errors.network;
    return t.booker.errors.generic;
  }

  const selection =
    selectedSlot && timeZone
      ? {
          date: formatLongDate(selectedSlot, timeZone, intlLocale),
          time: formatTimeRange(
            selectedSlot,
            new Date(new Date(selectedSlot).getTime() + eventType.durationMinutes * 60_000).toISOString(),
            timeZone,
            intlLocale,
            hour12,
          ),
        }
      : null;

  const meta = (
    <EventMeta
      host={host}
      eventType={eventType}
      lang={lang}
      timeZone={timeZone}
      onTimeZoneChange={setTimeZoneChoice}
      selection={isDesktop ? selection : null}
    />
  );

  const banner = reschedule ? (
    <Banner icon={<CalendarClock aria-hidden="true" />}>
      {t.booker.reschedule.banner(
        timeZone
          ? `${formatLongDate(reschedule.startTime, timeZone, intlLocale)}, ${formatTime(reschedule.startTime, timeZone, intlLocale, hour12)}`
          : "…",
      )}
    </Banner>
  ) : rescheduleInvalid ? (
    <Banner icon={<TriangleAlert aria-hidden="true" />}>{t.booker.reschedule.invalid}</Banner>
  ) : null;

  if (!host.available) {
    return (
      <PublicSurface className="max-w-2xl">
        <div className="p-6 sm:p-8">{meta}</div>
        <UnavailableNote className="border-t" title={t.booker.booker.unavailableTitle} description={t.booker.booker.unavailableDescription(host.name)} />
      </PublicSurface>
    );
  }

  const dayHeading = activeDate ? formatDayHeading(activeDate, intlLocale).long : "";

  return (
    <PublicSurface
      className={cn(
        "max-w-xl scroll-mt-0 lg:transition-[max-width] lg:duration-300 lg:ease-out motion-reduce:transition-none",
        formOpen ? "lg:max-w-[880px]" : "lg:max-w-[1080px]",
      )}
    >
      <div ref={topRef} className="scroll-mt-0" />
      {banner}

      {formOpen ? (
        <div className="lg:grid lg:min-h-[520px] lg:grid-cols-[320px_minmax(0,1fr)]">
          <StepHeader
            onBack={backFromForm}
            backLabel={t.booker.booker.back}
            title={t.booker.booker.enterDetails}
            subtitle={selection ? `${selection.date} · ${selection.time}` : undefined}
          />
          <section className="hidden p-6 lg:block">{meta}</section>
          <section className="p-5 sm:p-6 lg:border-l lg:p-8" aria-label={t.booker.booker.enterDetails}>
            <BookingForm
              values={details}
              onChange={(values) => {
                setDetails(values);
                if (Object.keys(errors).length > 0) setErrors({});
              }}
              errors={errors}
              formError={formError}
              submitting={submitting}
              rescheduling={Boolean(reschedule)}
              autoFocus={isDesktop}
              onBack={backFromForm}
              onSubmit={submit}
              captchaToken={captchaToken}
              captchaNonce={captchaNonce}
              onCaptchaToken={setCaptchaToken}
            />
          </section>
        </div>
      ) : (
        <div className="lg:grid lg:min-h-[520px] lg:grid-cols-[300px_minmax(0,1fr)_272px]">
          {!isDesktop && mobileStep === "time" && (
            <StepHeader
              onBack={() => setMobileStep("date")}
              backLabel={t.booker.booker.back}
              title={dayHeading || t.booker.booker.chooseTime}
              subtitle={`${eventType.title} · ${timeZone ?? ""}`}
            />
          )}
          <section className={cn("p-5 sm:p-6", mobileStep === "time" && "hidden lg:block")}>{meta}</section>
          <section
            aria-label={t.booker.booker.calendar}
            className={cn("border-t px-5 py-6 sm:px-6 lg:border-t-0 lg:border-l", mobileStep === "time" && "hidden lg:block")}
          >
            {month ? (
              <div className="mx-auto flex max-w-[420px] flex-col gap-4">
                <MonthCalendar
                  month={month}
                  weekStart={weekStart}
                  intlLocale={intlLocale}
                  today={today}
                  available={daySet}
                  selected={activeDate}
                  loading={loading}
                  minMonth={minMonth}
                  maxMonth={maxMonth}
                  onSelect={selectDay}
                  onMonthChange={changeMonth}
                />
                {entry.status === "error" && (
                  <Alert variant="destructive">
                    <TriangleAlert aria-hidden="true" />
                    <AlertDescription className="flex flex-col items-start gap-2">
                      {messageFor(entry.error)}
                      <Button variant="outline" size="sm" onClick={slots.reload}>
                        {t.booker.errors.retry}
                      </Button>
                    </AlertDescription>
                  </Alert>
                )}
                {entry.status === "ready" && days.length === 0 && (
                  <div className="flex flex-col items-center gap-2 text-center text-sm text-muted-foreground">
                    <p>{t.booker.booker.noSlotsMonth}</p>
                    {maxMonth && month < maxMonth && (
                      <Button variant="outline" size="sm" onClick={() => changeMonth(addMonths(month, 1))}>
                        {t.booker.booker.jumpToNextMonth}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <CalendarPlaceholder />
            )}
          </section>
          {showTimes && (
            <section
              aria-label={t.booker.booker.chooseTime}
              className="flex flex-col px-5 py-6 sm:px-6 lg:relative lg:border-l lg:p-0"
            >
              <TimeSlots
                day={activeDate}
                slots={daySlots}
                loading={loading || !timeZone}
                timeZone={timeZone ?? "UTC"}
                intlLocale={intlLocale}
                hour12={hour12}
                onHour12Change={setHour12Choice}
                onSelect={selectSlot}
                hideHeading={!isDesktop}
                className="lg:absolute lg:inset-0 lg:px-5 lg:pt-6"
              />
            </section>
          )}
        </div>
      )}
    </PublicSurface>
  );
}

function Banner({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 border-b bg-muted/60 px-5 py-3 text-sm sm:rounded-t-2xl sm:px-6 [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground">
      {icon}
      <p className="text-pretty">{children}</p>
    </div>
  );
}

function StepHeader({ onBack, backLabel, title, subtitle }: { onBack: () => void; backLabel: string; title: string; subtitle?: string }) {
  return (
    <div className="sticky top-0 z-10 flex items-center gap-2 border-b bg-background/95 px-3 py-2.5 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:bg-card/95 lg:hidden">
      <Button variant="ghost" size="icon" onClick={onBack} aria-label={backLabel}>
        <ArrowLeft aria-hidden="true" />
      </Button>
      <div className="flex min-w-0 flex-col">
        <h2 className="truncate text-sm font-semibold">{title}</h2>
        {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
      </div>
    </div>
  );
}

function CalendarPlaceholder() {
  return (
    <div className="mx-auto flex max-w-[420px] flex-col gap-4" aria-hidden="true">
      <div className="h-8 w-40 animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: 35 }, (_, i) => (
          <div key={i} className="aspect-square animate-pulse rounded-lg bg-muted/60 motion-reduce:animate-none" />
        ))}
      </div>
    </div>
  );
}
