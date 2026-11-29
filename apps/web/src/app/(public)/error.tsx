"use client";

import { RotateCcw } from "lucide-react";
import { useSyncExternalStore } from "react";
import { PublicSurface } from "@/components/booker/public-surface";
import { Button } from "@/components/ui/button";
import { defaultLocale, getDictionary, isLocale, type Locale } from "@/i18n";

function subscribe(): () => void {
  return () => {};
}

function documentLocale(): Locale {
  const lang = document.documentElement.lang;
  return isLocale(lang) ? lang : defaultLocale;
}

/** Error boundary of the public pages (API down, rate limited, …). */
export default function PublicError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const locale = useSyncExternalStore(subscribe, documentLocale, () => defaultLocale);
  const t = getDictionary(locale).booker.errors;
  return (
    <main id="main-content" className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-0 sm:px-6">
      <PublicSurface className="flex flex-col items-center gap-4 px-6 py-12 text-center">
        <h1 className="text-lg font-semibold">{t.pageTitle}</h1>
        <p className="text-sm text-muted-foreground">{t.generic}</p>
        <Button variant="outline" onClick={reset}>
          <RotateCcw data-icon="inline-start" aria-hidden="true" />
          {t.retry}
        </Button>
      </PublicSurface>
    </main>
  );
}
