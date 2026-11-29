"use client";

import { useMemo } from "react";
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/utils";
import { allTimeZones, timeZoneOffset } from "./format";

const label = (zone: string) => zone.replaceAll("_", " ");
const offsets = new Map<string, string>();
const offsetOf = (zone: string) => {
  let offset = offsets.get(zone);
  if (offset === undefined) {
    offset = timeZoneOffset(zone);
    offsets.set(zone, offset);
  }
  return offset;
};

/** Searchable select over every IANA time zone of the browser. */
export function TimeZoneSelect({
  id,
  value,
  onChange,
  disabled,
  invalid,
  className,
}: {
  id?: string;
  value: string;
  onChange: (zone: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
}) {
  const { t } = useI18n();
  const zones = useMemo(() => {
    const list = allTimeZones();
    return list.includes(value) ? list : [value, ...list];
  }, [value]);

  return (
    <Combobox
      items={zones}
      value={value}
      itemToStringLabel={label}
      onValueChange={(zone) => {
        if (typeof zone === "string" && zone) onChange(zone);
      }}
      disabled={disabled}
    >
      <ComboboxInput
        id={id}
        className={cn("w-full", className)}
        placeholder={t.dashboard.shared.searchTimeZone}
        aria-invalid={invalid || undefined}
        disabled={disabled}
      />
      <ComboboxContent>
        <ComboboxEmpty>{t.dashboard.shared.noTimeZone}</ComboboxEmpty>
        <ComboboxList>
          {(zone: string) => (
            <ComboboxItem key={zone} value={zone}>
              <span className="min-w-0 flex-1 truncate">{label(zone)}</span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{offsetOf(zone)}</span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
