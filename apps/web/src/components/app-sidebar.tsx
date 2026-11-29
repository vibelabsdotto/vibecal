"use client";

import type { ComponentProps } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { appNavigation, isActivePath } from "@/components/app-nav";
import { NavUser } from "@/components/nav-user";
import { ThemeToggle } from "@/components/theme-toggle";
import { Wordmark } from "@/components/wordmark";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { useI18n } from "@/i18n/client";
import type { User } from "@/lib/types";
import { cn } from "@/lib/utils";

export function AppSidebar({ user, ...props }: ComponentProps<typeof Sidebar> & { user: User }) {
  const pathname = usePathname();
  const { t } = useI18n();
  const { state, isMobile, openMobile, setOpenMobile } = useSidebar();
  const collapsed = !isMobile && state === "collapsed";
  const expanded = isMobile ? openMobile : !collapsed;
  const toggleLabel = expanded ? t.dashboard.nav.collapseSidebar : t.dashboard.nav.expandSidebar;

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader className={cn("h-16 flex-row items-center", collapsed && "justify-center")}>
        {!collapsed && (
          <SidebarMenu className="min-w-0 flex-1">
            <SidebarMenuItem>
              <SidebarMenuButton render={<Link href="/bookings" prefetch={false} onNavigate={() => setOpenMobile(false)} />}>
                <Wordmark />
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        )}
        <SidebarTrigger aria-label={toggleLabel} title={toggleLabel} aria-expanded={expanded} />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <nav aria-label={t.dashboard.nav.main}>
              <SidebarMenu>
                {appNavigation(t, user.role).map((item) => {
                  const active = isActivePath(pathname, item.href);
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        isActive={active}
                        tooltip={item.label}
                        render={<Link href={item.href} prefetch={false} aria-current={active ? "page" : undefined} onNavigate={() => setOpenMobile(false)} />}
                      >
                        <item.icon aria-hidden="true" />
                        <span>{item.label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </nav>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="shrink-0">
        <SidebarMenu>
          <SidebarMenuItem className={cn("flex items-center", collapsed ? "justify-center" : "justify-end")}>
            <ThemeToggle />
          </SidebarMenuItem>
        </SidebarMenu>
        <NavUser user={user} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
