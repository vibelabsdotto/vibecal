"use client";

import { Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useI18n } from "@/i18n/client";
import { formatClock, nextInterval, timeOptions, type Interval, type TimeFormat } from "../format";

const STARTS = timeOptions("start");
const ENDS = timeOptions("end");

/** Editable list of time ranges of one day (15-minute steps). */
export function DayIntervals({
  intervals,
  onChange,
  timeFormat,
  label,
  extra,
}: {
  intervals: Interval[];
  onChange: (intervals: Interval[]) => void;
  timeFormat: TimeFormat;
  /** Accessible name of the day, e.g. "Monday". */
  label: string;
  /** Extra controls next to the first range (copy button). */
  extra?: ReactNode;
}) {
  const { t } = useI18n();
  const copy = t.dashboard.availability.editor;
  const addable = nextInterval(intervals);

  const update = (index: number, patch: Partial<Interval>) => {
    onChange(
      intervals.map((interval, position) => {
        if (position !== index) return interval;
        const next = { ...interval, ...patch };
        if (patch.start !== undefined && next.end <= next.start) next.end = Math.min(next.start + 60, 1440);
        return next;
      }),
    );
  };

  return (
    <div className="flex flex-col gap-2">
      {intervals.map((interval, index) => (
        <div key={index} className="flex items-center gap-1.5">
          <NativeSelect
            size="sm"
            className="w-[6.5rem]"
            aria-label={`${label}: ${copy.from}`}
            value={interval.start}
            onChange={(event) => update(index, { start: Number(event.target.value) })}
          >
            {STARTS.map((minute) => (
              <NativeSelectOption key={minute} value={minute}>{formatClock(minute, timeFormat)}</NativeSelectOption>
            ))}
          </NativeSelect>
          <span className="text-muted-foreground" aria-hidden="true">–</span>
          <NativeSelect
            size="sm"
            className="w-[6.5rem]"
            aria-label={`${label}: ${copy.to}`}
            value={interval.end}
            onChange={(event) => update(index, { end: Number(event.target.value) })}
          >
            {ENDS.filter((minute) => minute > interval.start).map((minute) => (
              <NativeSelectOption key={minute} value={minute}>{formatClock(minute, timeFormat)}</NativeSelectOption>
            ))}
          </NativeSelect>
          {index === 0 ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={!addable}
                aria-label={`${label}: ${copy.addInterval}`}
                title={copy.addInterval}
                onClick={() => addable && onChange([...intervals, addable])}
              >
                <Plus />
              </Button>
              {extra}
            </>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`${label}: ${copy.removeInterval}`}
              title={copy.removeInterval}
              onClick={() => onChange(intervals.filter((_, position) => position !== index))}
            >
              <Trash2 />
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
