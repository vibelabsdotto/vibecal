import { ArrowRight, CalendarOff, Clock, Video } from "lucide-react";
import Link from "next/link";
import type { BookerDictionary } from "@/i18n/de/booker";
import type { PublicProfile } from "@/lib/types";
import { cn } from "@/lib/utils";
import { excerpt, withLang } from "./booker-utils";
import { formatDuration } from "./format";
import { HostAvatar } from "./host-avatar";
import { PublicSurface } from "./public-surface";

/** `/[username]`: host header and the list of bookable event types. */
export function ProfileView({ profile, t, lang }: { profile: PublicProfile; t: BookerDictionary; lang?: string }) {
  const { user, eventTypes } = profile;
  return (
    <PublicSurface>
      <header className="flex flex-col items-center gap-3 px-6 pt-10 pb-8 text-center">
        <HostAvatar name={user.name} className="size-16 text-xl" />
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-balance">{user.name}</h1>
          {user.available && eventTypes.length > 0 && <p className="text-sm text-muted-foreground">{t.profile.subtitle}</p>}
        </div>
      </header>

      {!user.available ? (
        <UnavailableNote className="border-t" title={t.profile.unavailableTitle} description={t.profile.unavailableDescription(user.name)} />
      ) : eventTypes.length === 0 ? (
        <p className="border-t px-6 py-12 text-center text-sm text-muted-foreground">{t.profile.empty}</p>
      ) : (
        <ul className="divide-y border-t">
          {eventTypes.map((eventType) => (
            <li key={eventType.slug}>
              <Link
                href={withLang(`/${encodeURIComponent(user.username)}/${encodeURIComponent(eventType.slug)}`, lang)}
                aria-label={t.profile.open(eventType.title)}
                className="group flex items-center gap-4 px-6 py-5 outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:last:rounded-b-2xl"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <h2 className="font-semibold leading-snug">{eventType.title}</h2>
                  {eventType.description && (
                    <p className="line-clamp-2 text-sm text-muted-foreground">{excerpt(eventType.description, 180)}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <MetaChip icon={<Clock aria-hidden="true" />}>{formatDuration(t, eventType.durationMinutes)}</MetaChip>
                    <MetaChip icon={<Video aria-hidden="true" />}>{t.googleMeet}</MetaChip>
                  </div>
                </div>
                <ArrowRight
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </PublicSurface>
  );
}

function MetaChip({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground [&_svg]:size-3.5">
      {icon}
      {children}
    </span>
  );
}

/** Friendly note when the host cannot take bookings (Google not connected). */
export function UnavailableNote({ title, description, className }: { title: string; description: string; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center gap-3 px-6 py-12 text-center", className)}>
      <div className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <CalendarOff className="size-5" aria-hidden="true" />
      </div>
      <div className="flex max-w-sm flex-col gap-1">
        <h2 className="font-medium">{title}</h2>
        <p className="text-sm text-muted-foreground text-pretty">{description}</p>
      </div>
    </div>
  );
}
