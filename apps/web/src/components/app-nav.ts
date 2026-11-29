import { CalendarClock, CalendarDays, Clock, Settings } from "lucide-react";
import type { Dictionary } from "@/i18n";

/** Dashboard navigation, shared by the sidebar and the mobile bottom nav. */
export function appNavigation(t: Dictionary) {
  return [
    { href: "/bookings", label: t.dashboard.nav.bookings, icon: CalendarDays },
    { href: "/event-types", label: t.dashboard.nav.eventTypes, icon: CalendarClock },
    { href: "/availability", label: t.dashboard.nav.availability, icon: Clock },
    { href: "/settings", label: t.dashboard.nav.settings, icon: Settings },
  ];
}

export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
