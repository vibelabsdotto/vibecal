import type { Metadata } from "next";
import { Booker } from "@/components/booker/booker";
import { excerpt } from "@/components/booker/booker-utils";
import { firstParam, getPublicEventType, getRescheduleBooking, langParam } from "@/components/booker/public-data";
import { PublicPage } from "@/components/public-page";
import { getDictionary } from "@/i18n";
import { getRequestLocale } from "@/i18n/server";

type Props = {
  params: Promise<{ username: string; slug: string }>;
  searchParams: Promise<{ lang?: string | string[]; rescheduleUid?: string | string[] }>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ username, slug }, { lang }] = await Promise.all([params, searchParams]);
  const { user, eventType } = await getPublicEventType(username, slug);
  const t = getDictionary(await getRequestLocale({ lang, fallback: user.locale }));
  const title = t.booker.meta.eventTitle(eventType.title, user.name);
  const description = eventType.description ? excerpt(eventType.description, 160) : t.booker.meta.eventDescription(eventType.title, user.name);
  return { title: { absolute: title }, description, openGraph: { title, description } };
}

export default async function BookerPage({ params, searchParams }: Props) {
  const [{ username, slug }, { lang, rescheduleUid: rescheduleParam }] = await Promise.all([params, searchParams]);
  const data = await getPublicEventType(username, slug);
  const locale = await getRequestLocale({ lang, fallback: data.user.locale });
  const rescheduleUid = firstParam(rescheduleParam);
  const found = rescheduleUid ? await getRescheduleBooking(rescheduleUid) : null;
  const reschedule = found && found.host.username === data.user.username ? found : null;
  return (
    <PublicPage locale={locale} className="max-w-none items-center px-0 py-0 sm:px-6 sm:py-10 lg:py-16">
      <Booker
        host={data.user}
        eventType={data.eventType}
        lang={langParam(lang)}
        reschedule={
          reschedule
            ? { uid: reschedule.uid, startTime: reschedule.startTime, name: reschedule.attendee.name, email: reschedule.attendee.email, timeZone: reschedule.attendee.timeZone }
            : null
        }
        rescheduleInvalid={Boolean(rescheduleUid) && !reschedule}
      />
    </PublicPage>
  );
}
