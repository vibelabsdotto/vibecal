import type { Metadata } from "next";
import { PageContainer, PageHeader } from "@/components/page-header";
import { getDictionary } from "@/i18n";
import { getCurrentUser } from "@/lib/server-api";

async function dictionary() {
  const user = await getCurrentUser();
  return getDictionary(user?.locale ?? "de");
}

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await dictionary()).dashboard.settings.title };
}

export default async function SettingsPage() {
  const t = await dictionary();
  return (
    <PageContainer>
      <PageHeader title={t.dashboard.settings.title} description={t.dashboard.settings.description} />
    </PageContainer>
  );
}
