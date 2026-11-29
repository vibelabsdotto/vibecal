import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { loadOrFail } from "@/components/dashboard/server-load";
import { GoogleCard, type GoogleResult } from "@/components/dashboard/settings/google-card";
import { ProfileCard } from "@/components/dashboard/settings/profile-card";
import { TokensCard } from "@/components/dashboard/settings/tokens-card";
import { PageContainer, PageHeader } from "@/components/page-header";
import { getDictionary } from "@/i18n";
import { webUrl } from "@/lib/env";
import { getCurrentUser } from "@/lib/server-api";
import type { ApiToken, GoogleStatus, ItemList } from "@/lib/types";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(): Promise<Metadata> {
  const user = await getCurrentUser();
  return { title: getDictionary(user?.locale ?? "de").dashboard.settings.title };
}

function googleResult(params: Record<string, string | string[] | undefined>): GoogleResult {
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const outcome = first(params.google);
  if (outcome === "connected") return { outcome: "connected" };
  if (outcome === "error") return { outcome: "error", reason: first(params.reason)?.slice(0, 80) ?? null };
  return null;
}

export default async function SettingsPage({ searchParams }: Props) {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  const t = getDictionary(user.locale);
  const origin = webUrl();
  const [google, tokens] = await Promise.all([loadOrFail<GoogleStatus>("/v1/google"), loadOrFail<ItemList<ApiToken>>("/v1/tokens")]);
  return (
    <PageContainer>
      <PageHeader title={t.dashboard.settings.title} description={t.dashboard.settings.description} />
      <ProfileCard key={`${user.locale}-${user.username}`} user={user} origin={origin} />
      <GoogleCard initial={google.ok ? google.data : null} result={googleResult(await searchParams)} />
      <TokensCard initial={tokens.ok ? tokens.data.items : null} user={user} origin={origin} />
    </PageContainer>
  );
}
