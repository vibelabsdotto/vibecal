import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NewScheduleButton, ScheduleList } from "@/components/dashboard/availability/schedule-list";
import { LoadError } from "@/components/dashboard/load-error";
import { loadOrFail } from "@/components/dashboard/server-load";
import { PageContainer, PageHeader } from "@/components/page-header";
import { getDictionary } from "@/i18n";
import { getCurrentUser } from "@/lib/server-api";
import type { ItemList, Schedule } from "@/lib/types";

export async function generateMetadata(): Promise<Metadata> {
  const user = await getCurrentUser();
  return { title: getDictionary(user?.locale ?? "de").dashboard.availability.title };
}

export default async function AvailabilityPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  const t = getDictionary(user.locale);
  const result = await loadOrFail<ItemList<Schedule>>("/v1/schedules");
  return (
    <PageContainer>
      <PageHeader
        title={t.dashboard.availability.title}
        description={t.dashboard.availability.description}
        actions={result.ok && result.data.items.length > 0 ? <NewScheduleButton timeZone={user.timeZone} /> : undefined}
      />
      {result.ok ? <ScheduleList initialItems={result.data.items} user={user} /> : <LoadError />}
    </PageContainer>
  );
}
