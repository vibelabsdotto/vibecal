import { CalendarClock, CalendarDays, Clock, Settings, ShieldCheck } from "lucide-react";
import type { Dictionary } from "@/i18n";
import type { Role } from "@/lib/types";

/** Dashboard navigation, shared by the sidebar and the mobile bottom nav. Admin only for admins. */
export function appNavigation(t: Dictionary, role: Role) {
  const items = [
    { href: "/bookings", label: t.dashboard.nav.bookings, icon: CalendarDays },
    { href: "/event-types", label: t.dashboard.nav.eventTypes, icon: CalendarClock },
    { href: "/availability", label: t.dashboard.nav.availability, icon: Clock },
    { href: "/settings", label: t.dashboard.nav.settings, icon: Settings },
  ];
  if (role === "admin") items.push({ href: "/admin", label: t.dashboard.nav.admin, icon: ShieldCheck });
  return items;
}

export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
