import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { getDictionary } from "@/i18n";
import { getRequestLocale } from "@/i18n/server";

export default async function NotFound() {
  const t = getDictionary(await getRequestLocale());
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">{t.common.notFound.title}</h1>
      <p className="text-sm text-muted-foreground">{t.common.notFound.description}</p>
      <Link href="/" className={buttonVariants({ variant: "outline" })}>{t.common.notFound.home}</Link>
    </main>
  );
}
