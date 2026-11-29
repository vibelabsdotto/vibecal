import type { Metadata } from "next";
import { PageContainer, PageHeader } from "@/components/page-header";
import { getDictionary } from "@/i18n";
import { getCurrentUser } from "@/lib/server-api";

async function dictionary() {
  const user = await getCurrentUser();
  return getDictionary(user?.locale ?? "de");
}

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await dictionary()).dashboard.eventTypes.title };
}

export default async function EventTypesPage() {
  const t = await dictionary();
  return (
    <PageContainer>
      <PageHeader title={t.dashboard.eventTypes.title} description={t.dashboard.eventTypes.description} />
    </PageContainer>
  );
}
