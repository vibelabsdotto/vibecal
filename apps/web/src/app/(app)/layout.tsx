import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/app-sidebar";
import { BottomNav } from "@/components/bottom-nav";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/toast";
import { getDictionary } from "@/i18n";
import { I18nProvider } from "@/i18n/client";
import { getCurrentUser } from "@/lib/server-api";

export const dynamic = "force-dynamic";

/** Authenticated app shell: sidebar, mobile bottom nav, user locale. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  const t = getDictionary(user.locale);
  return (
    <I18nProvider locale={user.locale}>
      <Toaster>
      <a href="#main-content" className="sr-only fixed top-2 left-2 z-50 rounded-md bg-background px-4 py-2 text-sm ring-2 ring-ring focus:not-sr-only">
        {t.common.skipToContent}
      </a>
      <SidebarProvider className="h-svh min-h-0 overflow-hidden">
        <AppSidebar user={user} />
        <SidebarInset className="min-h-0 min-w-0 overflow-hidden">
          <div id="main-content" tabIndex={-1} className="min-h-0 min-w-0 flex-1 overflow-auto outline-none">
            {children}
          </div>
          <BottomNav role={user.role} />
        </SidebarInset>
      </SidebarProvider>
      </Toaster>
    </I18nProvider>
  );
}
