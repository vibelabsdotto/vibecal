import type { ReactNode } from "react";
import { PublicFooter } from "@/components/public-footer";
import { Toaster } from "@/components/ui/toast";
import { getDictionary, type Locale } from "@/i18n";
import { I18nProvider } from "@/i18n/client";
import { cn } from "@/lib/utils";

/** Frame of a public page: locale provider, centered content, footer. */
export function PublicPage({ locale, className, children }: { locale: Locale; className?: string; children: ReactNode }) {
  return (
    <I18nProvider locale={locale}>
      <Toaster>
      <main id="main-content" className={cn("mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-8 sm:px-6", className)}>
        {children}
      </main>
      <PublicFooter t={getDictionary(locale)} />
      </Toaster>
    </I18nProvider>
  );
}
