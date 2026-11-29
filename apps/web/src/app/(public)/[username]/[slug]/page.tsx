import { PublicPage } from "@/components/public-page";
import { getDictionary } from "@/i18n";
import { getRequestLocale } from "@/i18n/server";

export default async function BookerPage({
  params,
  searchParams,
}: {
  params: Promise<{ username: string; slug: string }>;
  searchParams: Promise<{ lang?: string | string[] }>;
}) {
  const [{ username, slug }, { lang }] = await Promise.all([params, searchParams]);
  const locale = await getRequestLocale({ lang });
  const t = getDictionary(locale);
  return (
    <PublicPage locale={locale}>
      <h1 className="text-2xl font-semibold tracking-tight">{t.booker.eventType.title}</h1>
      <p className="text-sm text-muted-foreground">
        {username}/{slug} · {t.common.comingSoon}
      </p>
    </PublicPage>
  );
}
