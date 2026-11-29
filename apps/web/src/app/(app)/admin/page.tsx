import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AdminView } from "@/components/dashboard/admin/admin-view";
import { loadOrFail } from "@/components/dashboard/server-load";
import { PageContainer, PageHeader } from "@/components/page-header";
import { getDictionary } from "@/i18n";
import { getCurrentUser } from "@/lib/server-api";
import { getPublicInstance } from "@/lib/instance";
import type { AdminUser, InstanceSettings, ItemList } from "@/lib/types";

export async function generateMetadata(): Promise<Metadata> {
  const user = await getCurrentUser();
  return { title: getDictionary(user?.locale ?? "de").dashboard.admin.title };
}

/** Admins only; everyone else gets the 404 page (contract §8). */
export default async function AdminPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  if (user.role !== "admin") notFound();
  const t = getDictionary(user.locale);
  const [users, settings, instance] = await Promise.all([
    loadOrFail<ItemList<AdminUser>>("/v1/admin/users"),
    loadOrFail<InstanceSettings>("/v1/admin/settings"),
    getPublicInstance(),
  ]);
  return (
    <PageContainer>
      <PageHeader title={t.dashboard.admin.title} description={t.dashboard.admin.description} />
      <AdminView
        user={user}
        initialUsers={users.ok ? users.data.items : null}
        initialSettings={settings.ok ? settings.data : null}
        googleSignIn={instance.googleSignIn}
      />
    </PageContainer>
  );
}
