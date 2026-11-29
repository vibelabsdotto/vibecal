import type { Metadata } from "next";
import { ProfileView } from "@/components/booker/profile-view";
import { getPublicProfile, langParam } from "@/components/booker/public-data";
import { PublicPage } from "@/components/public-page";
import { getDictionary } from "@/i18n";
import { getRequestLocale } from "@/i18n/server";

type Props = {
  params: Promise<{ username: string }>;
  searchParams: Promise<{ lang?: string | string[] }>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ username }, { lang }] = await Promise.all([params, searchParams]);
  const profile = await getPublicProfile(username);
  const t = getDictionary(await getRequestLocale({ lang, fallback: profile.user.locale }));
  const title = t.booker.meta.profileTitle(profile.user.name);
  const description = t.booker.meta.profileDescription(profile.user.name);
  return { title, description, openGraph: { title, description, type: "profile" } };
}

export default async function ProfilePage({ params, searchParams }: Props) {
  const [{ username }, { lang }] = await Promise.all([params, searchParams]);
  const profile = await getPublicProfile(username);
  const locale = await getRequestLocale({ lang, fallback: profile.user.locale });
  return (
    <PublicPage locale={locale} className="max-w-2xl px-0 py-0 sm:px-6 sm:py-12">
      <ProfileView profile={profile} t={getDictionary(locale).booker} lang={langParam(lang)} />
    </PublicPage>
  );
}
