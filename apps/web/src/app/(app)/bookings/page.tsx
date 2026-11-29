import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BookingsView } from "@/components/dashboard/bookings/bookings-view";
import { OnboardingBanner } from "@/components/dashboard/onboarding-banner";
import { PageContainer, PageHeader } from "@/components/page-header";
import { getDictionary } from "@/i18n";
import { getCurrentUser } from "@/lib/server-api";

export async function generateMetadata(): Promise<Metadata> {
  const user = await getCurrentUser();
  return { title: getDictionary(user?.locale ?? "de").dashboard.bookings.title };
}

export default async function BookingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  const t = getDictionary(user.locale);
  return (
    <PageContainer>
      <PageHeader title={t.dashboard.bookings.title} description={t.dashboard.bookings.description} />
      {!user.googleConnected && <OnboardingBanner />}
      <BookingsView user={user} />
    </PageContainer>
  );
}
