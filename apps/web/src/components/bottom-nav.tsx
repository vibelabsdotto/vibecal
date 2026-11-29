"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { appNavigation, isActivePath } from "@/components/app-nav";
import { Button } from "@/components/ui/button";
import { useSidebar } from "@/components/ui/sidebar";
import { useI18n } from "@/i18n/client";
import type { Role } from "@/lib/types";
import { cn } from "@/lib/utils";

export function BottomNav({ role }: { role: Role }) {
  const pathname = usePathname();
  const { t } = useI18n();
  const { openMobile, toggleSidebar } = useSidebar();
  const items = appNavigation(t, role);
  return (
    <nav className={cn("grid shrink-0 border-t bg-background px-1 pb-[env(safe-area-inset-bottom)] md:hidden", items.length > 4 ? "grid-cols-6" : "grid-cols-5")} aria-label={t.dashboard.nav.main}>
      {items.map((item) => {
        const active = isActivePath(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={false}
            className={cn("flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-md px-1 py-2 text-xs text-muted-foreground outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring", active && "bg-accent font-medium text-accent-foreground")}
            aria-current={active ? "page" : undefined}
          >
            <item.icon className="size-4" aria-hidden="true" />
            <span className="max-w-full truncate">{item.label}</span>
          </Link>
        );
      })}
      <Button type="button" variant="ghost" size="xs" className="h-auto min-h-14 min-w-0 flex-col gap-1 px-1 py-2" aria-label={t.dashboard.nav.openNavigation} aria-expanded={openMobile} onClick={toggleSidebar}>
        <Menu aria-hidden="true" />
        <span>{t.dashboard.nav.more}</span>
      </Button>
    </nav>
  );
}
