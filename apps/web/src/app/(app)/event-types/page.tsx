import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NewEventTypeButton } from "@/components/dashboard/event-types/create-event-type-dialog";
import { EventTypesList } from "@/components/dashboard/event-types/event-types-list";
import { LoadError } from "@/components/dashboard/load-error";
import { OnboardingBanner } from "@/components/dashboard/onboarding-banner";
import { loadOrFail } from "@/components/dashboard/server-load";
import { PageContainer, PageHeader } from "@/components/page-header";
import { getDictionary } from "@/i18n";
import { webUrl } from "@/lib/env";
import { getCurrentUser } from "@/lib/server-api";
import type { EventType, ItemList } from "@/lib/types";

export async function generateMetadata(): Promise<Metadata> {
  const user = await getCurrentUser();
  return { title: getDictionary(user?.locale ?? "de").dashboard.eventTypes.title };
}

export default async function EventTypesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  const t = getDictionary(user.locale);
  const origin = webUrl();
  const result = await loadOrFail<ItemList<EventType>>("/v1/event-types");
  return (
    <PageContainer>
      <PageHeader
        title={t.dashboard.eventTypes.title}
        description={t.dashboard.eventTypes.description}
        actions={result.ok && result.data.items.length > 0 ? <NewEventTypeButton username={user.username} origin={origin} /> : undefined}
      />
      {!user.googleConnected && <OnboardingBanner />}
      {result.ok ? <EventTypesList initialItems={result.data.items} username={user.username} origin={origin} /> : <LoadError />}
    </PageContainer>
  );
}
