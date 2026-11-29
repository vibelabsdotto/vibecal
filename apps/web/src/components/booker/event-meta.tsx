"use client";

import { CalendarCheck, Clock, Video } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/client";
import type { PublicEventTypePage, PublicHost } from "@/lib/types";
import { cn } from "@/lib/utils";
import { withLang } from "./booker-utils";
import { formatDuration } from "./format";
import { HostAvatar } from "./host-avatar";
import { TimeZoneSelect } from "./timezone-select";

type Props = {
  host: PublicHost;
  eventType: PublicEventTypePage["eventType"];
  lang?: string;
  timeZone: string | null;
  onTimeZoneChange: (timeZone: string) => void;
  /** Chosen slot summary in the form step. */
  selection?: { date: string; time: string } | null;
  className?: string;
};

const LONG_DESCRIPTION = 240;

/** Left panel of the booker: host, title, duration, location, description, time zone. */
export function EventMeta({ host, eventType, lang, timeZone, onTimeZoneChange, selection, className }: Props) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const long = eventType.description.length > LONG_DESCRIPTION;

  return (
    <div className={cn("flex flex-col gap-5", className)}>
      <div className="flex flex-col gap-3">
        <Link
          href={withLang(`/${encodeURIComponent(host.username)}`, lang)}
          className="flex w-fit items-center gap-2 rounded-md text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <HostAvatar name={host.name} className="size-7 text-xs" />
          {host.name}
        </Link>
        <h1 className="text-xl leading-tight font-semibold tracking-tight text-balance">{eventType.title}</h1>
      </div>

      <ul className="flex flex-col gap-3 text-sm">
        {selection && (
          <MetaRow icon={<CalendarCheck aria-hidden="true" />} label={t.booker.booker.selected} strong>
            <span className="flex flex-col">
              <span>{selection.date}</span>
              <span className="text-muted-foreground">{selection.time}</span>
            </span>
          </MetaRow>
        )}
        <MetaRow icon={<Clock aria-hidden="true" />} label={t.booker.booker.duration}>
          {formatDuration(t.booker, eventType.durationMinutes)}
        </MetaRow>
        <MetaRow icon={<Video aria-hidden="true" />} label={t.booker.booker.location}>
          {t.booker.googleMeet}
        </MetaRow>
        <li className="flex min-h-8 items-center">
          <span className="sr-only">{t.booker.booker.timeZone}</span>
          {timeZone ? <TimeZoneSelect value={timeZone} onChange={onTimeZoneChange} /> : <Skeleton className="h-5 w-36" />}
        </li>
      </ul>

      {eventType.description && (
        <div className="flex flex-col items-start gap-1">
          <p
            className={cn(
              "text-sm leading-relaxed whitespace-pre-line text-muted-foreground [overflow-wrap:anywhere]",
              long && !expanded && "line-clamp-5",
            )}
          >
            {eventType.description}
          </p>
          {long && (
            <button
              type="button"
              onClick={() => setExpanded((value) => !value)}
              aria-expanded={expanded}
              className="rounded-sm text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {expanded ? t.booker.booker.showLess : t.booker.booker.showMore}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function MetaRow({ icon, label, strong, children }: { icon: ReactNode; label: string; strong?: boolean; children: ReactNode }) {
  return (
    <li className={cn("flex items-start gap-2", strong ? "font-medium text-foreground" : "text-foreground/90")}>
      <span className="flex h-5 shrink-0 items-center text-muted-foreground [&_svg]:size-4">{icon}</span>
      <span className="sr-only">{label}: </span>
      {children}
    </li>
  );
}
