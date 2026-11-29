"use client";

import { Globe } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/ui/combobox";
import { useI18n } from "@/i18n/client";
import { listTimeZones, timeZoneOffset } from "./booker-utils";

type ZoneOption = { value: string; name: string; offset: string; search: string };

/** Searchable IANA time zone picker of the booker meta panel. */
export function TimeZoneSelect({ value, onChange }: { value: string; onChange: (timeZone: string) => void }) {
  const { t } = useI18n();
  const options = useMemo<ZoneOption[]>(() => {
    const now = new Date();
    return listTimeZones([value]).map((zone) => {
      const name = zone.replace(/_/g, " ");
      const offset = timeZoneOffset(zone, now);
      return { value: zone, name, offset, search: `${name} ${offset}` };
    });
  }, [value]);
  const selected = options.find((option) => option.value === value) ?? null;

  return (
    <Combobox<ZoneOption>
      items={options}
      value={selected}
      onValueChange={(option) => {
        if (option) onChange(option.value);
      }}
      itemToStringLabel={(option) => option.search}
      isItemEqualToValue={(a, b) => a.value === b.value}
      autoHighlight
    >
      <ComboboxTrigger
        render={<Button variant="ghost" size="sm" />}
        aria-label={`${t.booker.booker.timeZone}: ${value}`}
        className="-ml-2 h-8 max-w-full justify-start gap-2 px-2 font-normal text-foreground"
      >
        <Globe className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="truncate">{selected?.name ?? value}</span>
      </ComboboxTrigger>
      <ComboboxContent className="w-80 min-w-0">
        <ComboboxInput showTrigger={false} placeholder={t.booker.booker.searchTimeZone} aria-label={t.booker.booker.searchTimeZone} />
        <ComboboxEmpty>{t.booker.booker.noTimeZone}</ComboboxEmpty>
        <ComboboxList>
          {(option: ZoneOption) => (
            <ComboboxItem key={option.value} value={option} className="gap-3">
              <span className="min-w-0 flex-1 truncate">{option.name}</span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{option.offset}</span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
