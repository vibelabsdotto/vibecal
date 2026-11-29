import Link from "next/link";
import { redirect } from "next/navigation";
import { Toaster } from "@/components/ui/toast";
import { Wordmark } from "@/components/wordmark";
import { I18nProvider } from "@/i18n/client";
import { getRequestLocale } from "@/i18n/server";
import { getCurrentUser } from "@/lib/server-api";

export const dynamic = "force-dynamic";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser().catch(() => null);
  if (user) redirect("/bookings");
  const locale = await getRequestLocale();
  return (
    <I18nProvider locale={locale}>
      <Toaster>
      <div className="flex min-h-svh flex-col bg-background">
        <header className="flex items-center px-6 py-4">
          <Link href="/sign-in" className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
            <Wordmark />
          </Link>
        </header>
        <main id="main-content" className="flex flex-1 items-center justify-center px-4 py-8">
          <div className="w-full max-w-sm">{children}</div>
        </main>
      </div>
      </Toaster>
    </I18nProvider>
  );
}
