import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EventTypeEditor } from "@/components/dashboard/event-types/event-type-editor";
import { LoadError } from "@/components/dashboard/load-error";
import { loadOrFail } from "@/components/dashboard/server-load";
import { PageContainer } from "@/components/page-header";
import { getDictionary } from "@/i18n";
import { getCurrentUser } from "@/lib/server-api";
import type { EventType, ItemList, Schedule } from "@/lib/types";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const user = await getCurrentUser();
  const result = await loadOrFail<EventType>(`/v1/event-types/${encodeURIComponent((await params).id)}`);
  return { title: result.ok ? result.data.title : getDictionary(user?.locale ?? "de").dashboard.eventTypes.title };
}

export default async function EventTypePage({ params }: Props) {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  const { id } = await params;
  const [eventType, schedules] = await Promise.all([
    loadOrFail<EventType>(`/v1/event-types/${encodeURIComponent(id)}`, { notFoundPage: true }),
    loadOrFail<ItemList<Schedule>>("/v1/schedules"),
  ]);
  return (
    <PageContainer>
      {eventType.ok && schedules.ok ? (
        <EventTypeEditor key={eventType.data.updatedAt} initial={eventType.data} schedules={schedules.data.items} username={user.username} />
      ) : (
        <LoadError />
      )}
    </PageContainer>
  );
}
