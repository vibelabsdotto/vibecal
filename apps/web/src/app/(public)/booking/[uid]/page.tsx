import { PublicPage } from "@/components/public-page";
import { getDictionary } from "@/i18n";
import { getRequestLocale } from "@/i18n/server";

export default async function BookingPage({ searchParams }: { searchParams: Promise<{ lang?: string | string[] }> }) {
  const { lang } = await searchParams;
  const locale = await getRequestLocale({ lang });
  const t = getDictionary(locale);
  return (
    <PublicPage locale={locale}>
      <h1 className="text-2xl font-semibold tracking-tight">{t.booker.booking.title}</h1>
      <p className="text-sm text-muted-foreground">{t.common.comingSoon}</p>
    </PublicPage>
  );
}
