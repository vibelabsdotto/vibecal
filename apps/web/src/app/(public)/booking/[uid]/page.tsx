import type { Metadata } from "next";
import { BookingView } from "@/components/booker/booking-view";
import { getPublicBooking, langParam } from "@/components/booker/public-data";
import { PublicPage } from "@/components/public-page";
import { getDictionary } from "@/i18n";
import { getRequestLocale } from "@/i18n/server";

type Props = {
  params: Promise<{ uid: string }>;
  searchParams: Promise<{ lang?: string | string[] }>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ uid }, { lang }] = await Promise.all([params, searchParams]);
  const booking = await getPublicBooking(uid);
  const t = getDictionary(await getRequestLocale({ lang }));
  const title = t.booker.meta.bookingTitle(booking.eventType?.title ?? booking.title, booking.host.name);
  const description = t.booker.meta.bookingDescription;
  return {
    title: { absolute: title },
    description,
    openGraph: { title, description },
    robots: { index: false, follow: false },
  };
}

export default async function BookingPage({ params, searchParams }: Props) {
  const [{ uid }, { lang }] = await Promise.all([params, searchParams]);
  const booking = await getPublicBooking(uid);
  const locale = await getRequestLocale({ lang });
  return (
    <PublicPage locale={locale} className="max-w-2xl px-0 py-0 sm:px-6 sm:py-12">
      <BookingView booking={booking} lang={langParam(lang)} />
    </PublicPage>
  );
}
