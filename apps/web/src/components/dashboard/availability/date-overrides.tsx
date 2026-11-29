"use client";

import { CalendarOff, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { de, enUS } from "react-day-picker/locale";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldContent, FieldLabel } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/i18n/client";
import { firstInvalidInterval, formatClock, formatDateKey, localDateKey, type Interval, type TimeFormat } from "../format";
import { DayIntervals } from "./day-intervals";

/** One override date: empty `intervals` = unavailable all day. */
export type Override = { date: string; intervals: Interval[] };

const keyOf = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const dateOf = (key: string) => {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
};

/** List of date overrides plus the dialog to add or edit them. */
export function DateOverrides({
  overrides,
  onChange,
  timeZone,
  timeFormat,
  weekStart,
}: {
  overrides: Override[];
  onChange: (overrides: Override[]) => void;
  timeZone: string;
  timeFormat: TimeFormat;
  weekStart: number;
}) {
  const { t, locale } = useI18n();
  const copy = t.dashboard.availability.editor;
  const [editing, setEditing] = useState<Override[] | null>(null);
  const sorted = [...overrides].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="flex flex-col gap-3">
      {sorted.length === 0 ? (
        <p className="text-sm text-muted-foreground">{copy.noOverrides}</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {sorted.map((override) => {
            const label = formatDateKey(override.date, locale);
            return (
              <li key={override.date} className="flex items-center gap-3 px-3 py-2">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-medium">{label}</span>
                  <span className="text-xs text-muted-foreground">
                    {override.intervals.length === 0
                      ? copy.unavailableAllDay
                      : override.intervals.map((i) => `${formatClock(i.start, timeFormat)} – ${formatClock(i.end, timeFormat)}`).join(", ")}
                  </span>
                </div>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`${t.dashboard.shared.edit}: ${label}`} title={t.dashboard.shared.edit} onClick={() => setEditing([override])}>
                  <Pencil />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={copy.removeOverride(label)}
                  title={copy.removeOverride(label)}
                  onClick={() => onChange(overrides.filter((item) => item.date !== override.date))}
                >
                  <Trash2 />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <Button type="button" variant="outline" className="w-fit" onClick={() => setEditing([])}>
        <Plus data-icon="inline-start" />
        {copy.addOverride}
      </Button>
      {editing && (
        <OverrideDialog
          initial={editing}
          existing={overrides}
          timeZone={timeZone}
          timeFormat={timeFormat}
          weekStart={weekStart}
          calendarLocale={locale === "de" ? de : enUS}
          onClose={() => setEditing(null)}
          onSave={(dates, intervals) => {
            const replaced = new Set([...dates, ...editing.map((item) => item.date)]);
            onChange([...overrides.filter((item) => !replaced.has(item.date)), ...dates.map((date) => ({ date, intervals }))]);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function OverrideDialog({
  initial,
  existing,
  timeZone,
  timeFormat,
  weekStart,
  calendarLocale,
  onClose,
  onSave,
}: {
  initial: Override[];
  existing: Override[];
  timeZone: string;
  timeFormat: TimeFormat;
  weekStart: number;
  calendarLocale: typeof de;
  onClose: () => void;
  onSave: (dates: string[], intervals: Interval[]) => void;
}) {
  const { t } = useI18n();
  const copy = t.dashboard.availability.editor.overrideDialog;
  const [dates, setDates] = useState<string[]>(initial.map((item) => item.date));
  const [unavailable, setUnavailable] = useState(initial.length > 0 ? initial[0].intervals.length === 0 : false);
  const [intervals, setIntervals] = useState<Interval[]>(initial[0]?.intervals.length ? initial[0].intervals : [{ start: 9 * 60, end: 17 * 60 }]);
  const todayKey = localDateKey(new Date(), timeZone);
  const existingDates = new Set(existing.map((item) => item.date));
  const valid = dates.length > 0 && (unavailable || (intervals.length > 0 && firstInvalidInterval(intervals) === -1));

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-6 sm:flex-row">
          <Calendar
            mode="multiple"
            className="mx-auto rounded-lg border sm:mx-0 [--cell-size:--spacing(9)]"
            locale={calendarLocale}
            weekStartsOn={weekStart as 0 | 1}
            selected={dates.map(dateOf)}
            defaultMonth={dates[0] ? dateOf(dates[0]) : dateOf(todayKey)}
            startMonth={dateOf(todayKey)}
            onSelect={(selection) => setDates((selection ?? []).map(keyOf).sort())}
            disabled={(date) => keyOf(date) < todayKey}
            modifiers={{ override: (date) => existingDates.has(keyOf(date)) }}
            modifiersClassNames={{ override: "[&>button]:underline [&>button]:decoration-dotted [&>button]:underline-offset-4" }}
          />
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <p className="text-sm font-medium">{dates.length === 0 ? copy.pickDates : copy.selected(dates.length)}</p>
            <Field orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor="override-unavailable">{copy.unavailable}</FieldLabel>
              </FieldContent>
              <Switch id="override-unavailable" checked={unavailable} onCheckedChange={setUnavailable} />
            </Field>
            {!unavailable && (
              <div className="flex flex-col gap-2">
                <p className="text-sm text-muted-foreground">{copy.hours}</p>
                <DayIntervals intervals={intervals} onChange={setIntervals} timeFormat={timeFormat} label={copy.hours} />
                {intervals.length > 0 && firstInvalidInterval(intervals) !== -1 && (
                  <p className="text-xs text-destructive" role="alert">{t.dashboard.availability.editor.invalidInterval}</p>
                )}
              </div>
            )}
            {unavailable && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <CalendarOff className="size-4" aria-hidden="true" />
                {t.dashboard.availability.editor.unavailableAllDay}
              </p>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>{t.dashboard.shared.cancel}</Button>
          <Button type="button" disabled={!valid} onClick={() => onSave(dates, unavailable ? [] : intervals)}>{copy.save}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
