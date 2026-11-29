"use client";

import { Copy } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/i18n/client";
import { firstInvalidInterval, orderedWeekdays, type Interval, type TimeFormat } from "../format";
import { DayIntervals } from "./day-intervals";

export type Week = Interval[][];
const DEFAULT_RANGE: Interval = { start: 9 * 60, end: 17 * 60 };

/** Weekly hours: per weekday a toggle plus one or more ranges, with "copy times to…". */
export function WeeklyEditor({
  week,
  onChange,
  timeFormat,
  weekStart,
  errorDays,
}: {
  week: Week;
  onChange: (week: Week) => void;
  timeFormat: TimeFormat;
  weekStart: number;
  /** Weekdays the API rejected. */
  errorDays: Set<number>;
}) {
  const { t, locale } = useI18n();
  const copy = t.dashboard.availability.editor;
  const days = orderedWeekdays(locale, weekStart, "long");
  const remembered = useRef<Record<number, Interval[]>>({});

  const setDay = (weekday: number, intervals: Interval[]) => onChange(week.map((day, index) => (index === weekday ? intervals : day)));

  return (
    <div className="flex flex-col divide-y">
      {days.map(({ weekday, label }) => {
        const intervals = week[weekday];
        const enabled = intervals.length > 0;
        const invalid = errorDays.has(weekday) || firstInvalidInterval(intervals) !== -1;
        return (
          <div key={weekday} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:gap-4">
            <div className="flex h-7 items-center gap-3 sm:w-36 sm:shrink-0">
              <Switch
                id={`day-${weekday}`}
                checked={enabled}
                aria-label={copy.dayToggle(label)}
                onCheckedChange={(checked) => {
                  if (checked) setDay(weekday, remembered.current[weekday] ?? [DEFAULT_RANGE]);
                  else {
                    remembered.current[weekday] = intervals;
                    setDay(weekday, []);
                  }
                }}
              />
              <Label htmlFor={`day-${weekday}`} className="font-medium">{label}</Label>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              {enabled ? (
                <DayIntervals
                  intervals={intervals}
                  label={label}
                  timeFormat={timeFormat}
                  onChange={(next) => setDay(weekday, next)}
                  extra={<CopyTimes source={weekday} sourceLabel={label} days={days} onApply={(targets) => onChange(week.map((day, index) => (targets.includes(index) ? intervals.map((i) => ({ ...i })) : day)))} />}
                />
              ) : (
                <p className="flex h-7 items-center text-sm text-muted-foreground">{copy.unavailable}</p>
              )}
              {enabled && invalid && <p className="text-xs text-destructive" role="alert">{copy.invalidInterval}</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CopyTimes({ source, sourceLabel, days, onApply }: { source: number; sourceLabel: string; days: { weekday: number; label: string }[]; onApply: (targets: number[]) => void }) {
  const { t } = useI18n();
  const copy = t.dashboard.availability.editor;
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const others = days.filter((day) => day.weekday !== source);
  const allSelected = selected.length === others.length;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setSelected([]);
      }}
    >
      <PopoverTrigger render={<Button type="button" variant="ghost" size="icon-sm" aria-label={`${sourceLabel}: ${copy.copyTimes}`} title={copy.copyTimes} />}>
        <Copy />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-56 gap-3">
        <PopoverTitle className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{copy.copyTitle}</PopoverTitle>
        <div className="flex flex-col gap-2">
          <Label className="font-normal">
            <Checkbox checked={allSelected} onCheckedChange={(checked) => setSelected(checked ? others.map((day) => day.weekday) : [])} />
            {copy.selectAll}
          </Label>
          {others.map((day) => (
            <Label key={day.weekday} className="font-normal">
              <Checkbox
                checked={selected.includes(day.weekday)}
                onCheckedChange={(checked) => setSelected((current) => (checked ? [...current, day.weekday] : current.filter((value) => value !== day.weekday)))}
              />
              {day.label}
            </Label>
          ))}
        </div>
        <Button
          type="button"
          size="sm"
          disabled={selected.length === 0}
          onClick={() => {
            onApply(selected);
            setOpen(false);
          }}
        >
          {copy.apply}
        </Button>
      </PopoverContent>
    </Popover>
  );
}
