"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/utils";
import { addDays, addMonths, monthEnd, monthGrid, monthOf, monthStart, type DateKey, type MonthKey } from "./booker-utils";

type Props = {
  month: MonthKey;
  weekStart: number;
  intlLocale: string;
  today: DateKey | null;
  /** Days with at least one slot. */
  available: ReadonlySet<DateKey>;
  selected: DateKey | null;
  loading: boolean;
  minMonth: MonthKey | null;
  maxMonth: MonthKey | null;
  onSelect: (day: DateKey) => void;
  onMonthChange: (month: MonthKey) => void;
};

/**
 * Month grid of the booker (Cal.com style): days with slots are bold and
 * clickable, the rest stays focusable but inert. Arrow keys move by day and
 * week, Home/End to the week edges, PageUp/PageDown by month.
 */
export function MonthCalendar({
  month,
  weekStart,
  intlLocale,
  today,
  available,
  selected,
  loading,
  minMonth,
  maxMonth,
  onSelect,
  onMonthChange,
}: Props) {
  const { t } = useI18n();
  const gridRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<DateKey | null>(null);
  const [focused, setFocused] = useState<DateKey | null>(null);

  const weeks = useMemo(() => monthGrid(month, weekStart), [month, weekStart]);
  const labels = useMemo(() => {
    const monthDate = new Date(`${month}-15T12:00:00Z`);
    const weekdayFormat = new Intl.DateTimeFormat(intlLocale, { weekday: "short", timeZone: "UTC" });
    const weekdayLong = new Intl.DateTimeFormat(intlLocale, { weekday: "long", timeZone: "UTC" });
    // 2023-01-01 was a Sunday: offset from there to get each weekday.
    const weekdays = Array.from({ length: 7 }, (_, i) => {
      const date = new Date(Date.UTC(2023, 0, 1 + ((weekStart + i) % 7), 12));
      return { short: weekdayFormat.format(date), long: weekdayLong.format(date) };
    });
    return {
      month: new Intl.DateTimeFormat(intlLocale, { month: "long", timeZone: "UTC" }).format(monthDate),
      year: new Intl.DateTimeFormat(intlLocale, { year: "numeric", timeZone: "UTC" }).format(monthDate),
      weekdays,
      day: new Intl.DateTimeFormat(intlLocale, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
    };
  }, [month, intlLocale, weekStart]);

  const canPrev = minMonth !== null && month > minMonth;
  const canNext = maxMonth !== null && month < maxMonth;

  const firstAvailable = useMemo(() => [...available].sort()[0] ?? null, [available]);
  const tabStop =
    (focused && monthOf(focused) === month && focused) ||
    (selected && monthOf(selected) === month && selected) ||
    firstAvailable ||
    (today && monthOf(today) === month ? today : monthStart(month));

  useEffect(() => {
    const target = pendingFocus.current;
    if (!target || monthOf(target) !== month) return;
    pendingFocus.current = null;
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${target}"]`)?.focus();
  }, [month]);

  function moveFocus(target: DateKey) {
    const targetMonth = monthOf(target);
    if ((minMonth && targetMonth < minMonth) || (maxMonth && targetMonth > maxMonth)) return;
    setFocused(target);
    if (targetMonth !== month) {
      pendingFocus.current = target;
      onMonthChange(targetMonth);
      return;
    }
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${target}"]`)?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const day = (event.target as HTMLElement).dataset.day;
    if (!day) return;
    const column = (new Date(`${day}T12:00:00Z`).getUTCDay() - weekStart + 7) % 7;
    const moves: Record<string, () => DateKey> = {
      ArrowLeft: () => addDays(day, -1),
      ArrowRight: () => addDays(day, 1),
      ArrowUp: () => addDays(day, -7),
      ArrowDown: () => addDays(day, 7),
      Home: () => addDays(day, -column),
      End: () => addDays(day, 6 - column),
      PageUp: () => clampDay(addMonths(month, -1), Number(day.slice(8))),
      PageDown: () => clampDay(addMonths(month, 1), Number(day.slice(8))),
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    moveFocus(move());
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold" aria-live="polite">
          {labels.month} <span className="font-normal text-muted-foreground">{labels.year}</span>
        </h2>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t.booker.booker.previousMonth}
            disabled={!canPrev}
            onClick={() => onMonthChange(addMonths(month, -1))}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t.booker.booker.nextMonth}
            disabled={!canNext}
            onClick={() => onMonthChange(addMonths(month, 1))}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div ref={gridRef} role="grid" aria-label={`${labels.month} ${labels.year}`} aria-busy={loading} onKeyDown={onKeyDown} className="flex flex-col gap-1">
        <div role="row" className="grid grid-cols-7 gap-1">
          {labels.weekdays.map((weekday) => (
            <div key={weekday.long} role="columnheader" aria-label={weekday.long} className="py-1 text-center text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {weekday.short}
            </div>
          ))}
        </div>
        {weeks.map((week) => (
          <div key={week.find(Boolean)} role="row" className="grid grid-cols-7 gap-1">
            {week.map((day, index) => {
              if (!day) return <div key={`empty-${index}`} role="gridcell" aria-hidden="true" />;
              const isAvailable = !loading && available.has(day);
              const isSelected = isAvailable && day === selected;
              const isToday = day === today;
              const label = labels.day.format(new Date(`${day}T12:00:00Z`));
              return (
                <div key={day} role="gridcell" aria-selected={isSelected}>
                  <button
                    type="button"
                    data-day={day}
                    tabIndex={day === tabStop ? 0 : -1}
                    aria-disabled={!isAvailable}
                    aria-pressed={isSelected}
                    aria-current={isToday ? "date" : undefined}
                    aria-label={isAvailable ? `${label}, ${t.booker.booker.available}` : label}
                    onFocus={() => setFocused(day)}
                    onClick={() => {
                      if (isAvailable) onSelect(day);
                    }}
                    className={cn(
                      "relative flex aspect-square w-full items-center justify-center rounded-lg text-sm tabular-nums outline-none transition-[background-color,color,box-shadow] duration-150 focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
                      isSelected
                        ? "bg-primary font-semibold text-primary-foreground"
                        : isAvailable
                          ? "bg-foreground/[0.07] font-semibold text-foreground hover:ring-1 hover:ring-foreground/60 dark:bg-foreground/10"
                          : "cursor-default text-muted-foreground/70",
                      loading && "animate-pulse motion-reduce:animate-none",
                      isToday &&
                        "after:absolute after:bottom-[18%] after:left-1/2 after:size-1 after:-translate-x-1/2 after:rounded-full after:bg-current",
                    )}
                  >
                    {Number(day.slice(8))}
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function clampDay(month: MonthKey, day: number): DateKey {
  const last = Number(monthEnd(month).slice(8));
  return `${month}-${String(Math.min(day, last)).padStart(2, "0")}`;
}
