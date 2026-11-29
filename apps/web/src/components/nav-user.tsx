"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronsUpDown, ExternalLink, LogOut } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import { useI18n } from "@/i18n/client";
import { authClient } from "@/lib/auth-client";
import type { User } from "@/lib/types";
import { initials } from "@/lib/utils";

export function NavUser({ user }: { user: Pick<User, "name" | "email" | "username"> }) {
  const { isMobile } = useSidebar();
  const { t } = useI18n();
  const router = useRouter();
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const name = user.name?.trim() || user.email;

  async function signOut() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(false);
    try {
      const result = await authClient.signOut();
      if (result.error) throw new Error("Sign-out failed");
      router.replace("/sign-in");
      router.refresh();
    } catch {
      setError(true);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            disabled={busy}
            aria-busy={busy}
            aria-label={t.dashboard.user.account(name)}
            render={<SidebarMenuButton size="lg" className="aria-expanded:bg-muted" />}
          >
            <Avatar><AvatarFallback>{initials(name)}</AvatarFallback></Avatar>
            <div className="grid min-w-0 flex-1 text-left text-sm leading-tight">
              <span className="truncate font-medium">{name}</span>
              <span className="truncate text-xs text-muted-foreground">{user.email}</span>
            </div>
            <ChevronsUpDown className="ml-auto" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-64 max-w-[calc(100vw-2rem)]" side={isMobile ? "top" : "right"} align="end" sideOffset={4}>
            <DropdownMenuGroup>
              <DropdownMenuLabel className="p-0 font-normal">
                <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                  <Avatar><AvatarFallback>{initials(name)}</AvatarFallback></Avatar>
                  <div className="grid min-w-0 flex-1 gap-1 leading-tight">
                    <span className="truncate font-medium">{name}</span>
                    <span className="truncate text-xs text-muted-foreground">{user.email}</span>
                  </div>
                </div>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem render={<a href={`/${user.username}`} target="_blank" rel="noreferrer" />}>
                <ExternalLink aria-hidden="true" />
                {t.dashboard.user.publicPage}
                <span className="ml-auto truncate font-mono text-xs text-muted-foreground">/{user.username}</span>
              </DropdownMenuItem>
              <DropdownMenuItem disabled={busy} onClick={signOut}>
                <LogOut aria-hidden="true" />
                {busy ? t.dashboard.user.signingOut : t.dashboard.user.signOut}
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        {error && <Alert variant="destructive"><AlertDescription>{t.dashboard.user.signOutFailed}</AlertDescription></Alert>}
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
