"use client";

import { CalendarPlus } from "lucide-react";
import Link from "next/link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";

/** Shown on bookings and event types while Google Calendar is not connected. */
export function OnboardingBanner() {
  const { t } = useI18n();
  return (
    <Alert role="status" className="px-3 py-3">
      <CalendarPlus />
      <AlertTitle>{t.dashboard.onboarding.title}</AlertTitle>
      <AlertDescription>{t.dashboard.onboarding.description}</AlertDescription>
      <div className="col-start-2 mt-2">
        <Button size="sm" nativeButton={false} render={<Link href="/settings#google" />}>{t.dashboard.onboarding.action}</Button>
      </div>
    </Alert>
  );
}
