"use client";

import { CalendarSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/utils";
import { formatDayHeading, formatTime, type DateKey } from "./booker-utils";

type Props = {
  day: DateKey | null;
  slots: string[];
  loading: boolean;
  timeZone: string;
  intlLocale: string;
  hour12: boolean;
  onHour12Change: (hour12: boolean) => void;
  onSelect: (slot: string) => void;
  /** Hide the weekday heading (the mobile step header already shows it). */
  hideHeading?: boolean;
  className?: string;
};

/** Slot column for the selected day with the 12/24 h toggle. */
export function TimeSlots({ day, slots, loading, timeZone, intlLocale, hour12, onHour12Change, onSelect, hideHeading, className }: Props) {
  const { t } = useI18n();
  const heading = day ? formatDayHeading(day, intlLocale) : null;

  return (
    <div className={cn("flex min-h-0 flex-col gap-4", className)}>
      <div className="flex min-h-8 items-center justify-between gap-2">
        {heading && !hideHeading ? (
          <h2 className="text-base font-semibold">
            {heading.weekday} <span className="font-normal text-muted-foreground">{heading.day}</span>
          </h2>
        ) : (
          <span />
        )}
        <HourCycleToggle hour12={hour12} onChange={onHour12Change} />
      </div>

      {loading ? (
        <div className="flex flex-col gap-2" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-10 rounded-lg" />
          ))}
        </div>
      ) : !day ? (
        <EmptySlots text={t.booker.booker.selectDay} />
      ) : slots.length === 0 ? (
        <EmptySlots text={t.booker.booker.noSlotsDay} />
      ) : (
        <ul aria-label={heading ? t.booker.booker.timesFor(heading.long) : undefined} className="-mx-1 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-1 pb-1 lg:pb-8 lg:[mask-image:linear-gradient(to_bottom,var(--background)_calc(100%-2.5rem),transparent)]">
          {slots.map((slot) => (
            <li key={slot}>
              <Button
                variant="outline"
                onClick={() => onSelect(slot)}
                className="h-10 w-full rounded-lg text-sm font-semibold tabular-nums hover:border-foreground/60 dark:hover:border-foreground/60"
              >
                {formatTime(slot, timeZone, intlLocale, hour12)}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EmptySlots({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
      <CalendarSearch className="size-5" aria-hidden="true" />
      <p className="text-pretty">{text}</p>
    </div>
  );
}

function HourCycleToggle({ hour12, onChange }: { hour12: boolean; onChange: (hour12: boolean) => void }) {
  const { t } = useI18n();
  const options = [
    { value: true, label: t.booker.booker.hour12 },
    { value: false, label: t.booker.booker.hour24 },
  ];
  return (
    <div role="group" aria-label={t.booker.booker.timeFormat} className="inline-flex shrink-0 rounded-lg bg-muted p-0.5">
      {options.map((option) => (
        <button
          key={option.label}
          type="button"
          aria-pressed={hour12 === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "h-6 rounded-md px-2 text-xs font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
            hour12 === option.value ? "bg-background text-foreground shadow-sm dark:bg-input/60" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
