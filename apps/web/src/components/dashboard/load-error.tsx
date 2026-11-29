"use client";

import { CloudOff, RotateCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { useI18n } from "@/i18n/client";

/** Retry state when the initial data of a page could not be loaded. */
export function LoadError({ onRetry }: { onRetry?: () => void }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon"><CloudOff /></EmptyMedia>
        <EmptyTitle>{t.dashboard.shared.loadFailed}</EmptyTitle>
        <EmptyDescription>{t.dashboard.shared.loadFailedHint}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button type="button" variant="outline" disabled={pending} onClick={() => (onRetry ? onRetry() : startTransition(() => router.refresh()))}>
          <RotateCw data-icon="inline-start" className={pending ? "animate-spin" : undefined} />
          {t.dashboard.shared.retry}
        </Button>
      </EmptyContent>
    </Empty>
  );
}
