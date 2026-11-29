import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ScheduleEditor } from "@/components/dashboard/availability/schedule-editor";
import { LoadError } from "@/components/dashboard/load-error";
import { loadOrFail } from "@/components/dashboard/server-load";
import { PageContainer } from "@/components/page-header";
import { getDictionary } from "@/i18n";
import { getCurrentUser } from "@/lib/server-api";
import type { Schedule } from "@/lib/types";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const user = await getCurrentUser();
  const result = await loadOrFail<Schedule>(`/v1/schedules/${encodeURIComponent((await params).id)}`);
  return { title: result.ok ? result.data.name : getDictionary(user?.locale ?? "de").dashboard.availability.title };
}

export default async function SchedulePage({ params }: Props) {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  const { id } = await params;
  const result = await loadOrFail<Schedule>(`/v1/schedules/${encodeURIComponent(id)}`, { notFoundPage: true });
  return (
    <PageContainer>
      {result.ok ? <ScheduleEditor key={result.data.updatedAt} initial={result.data} user={user} /> : <LoadError />}
    </PageContainer>
  );
}
