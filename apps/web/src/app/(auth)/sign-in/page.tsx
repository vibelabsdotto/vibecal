import type { Metadata } from "next";
import { Suspense } from "react";
import { SignInForm } from "@/components/auth-forms";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary } from "@/i18n";
import { getRequestLocale } from "@/i18n/server";
import { getPublicInstance } from "@/lib/instance";

export async function generateMetadata(): Promise<Metadata> {
  return { title: getDictionary(await getRequestLocale()).common.auth.signIn };
}

export default async function Page() {
  const [locale, instance] = await Promise.all([getRequestLocale(), getPublicInstance()]);
  const t = getDictionary(locale);
  return (
    <Suspense
      fallback={
        <Card aria-busy="true" aria-label={t.common.auth.loadingForm}>
          <CardHeader>
            <Skeleton className="h-6 w-32" />
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </CardContent>
        </Card>
      }
    >
      <SignInForm instance={instance} />
    </Suspense>
  );
}
