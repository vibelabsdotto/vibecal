"use client";

import { CalendarCheck2, RefreshCw, TriangleAlert, Unplug } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/i18n/client";
import { api } from "@/lib/api";
import type { GoogleStatus } from "@/lib/types";
import { ConfirmDialog } from "../confirm-dialog";
import { LoadError } from "../load-error";
import { toastError, toastFailure, toastSuccess } from "../notify";
import { OptionSelect } from "../option-select";

export type GoogleResult = { outcome: "connected" } | { outcome: "error"; reason: string | null } | null;

const WRITABLE = new Set(["owner", "writer"]);
const DISCONNECTED: GoogleStatus = { connected: false, status: null, email: null, targetCalendarId: null, calendars: [] };

/** Google Calendar connection: connect/reconnect, target and conflict calendars, sync, disconnect. */
export function GoogleCard({ initial, result }: { initial: GoogleStatus | null; result: GoogleResult }) {
  const { t } = useI18n();
  const copy = t.dashboard.settings.google;
  const router = useRouter();
  const [status, setStatus] = useState(initial);
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  useEffect(() => {
    if (!result) return;
    // Child effects run before the Toaster provider subscribes to the toast manager; defer one tick.
    const timer = setTimeout(() => {
      if (result.outcome === "connected") toastSuccess(copy.connected);
      else toastFailure(copy.connectError, result.reason ? copy.connectErrorReason(result.reason) : undefined);
      router.replace("/settings#google", { scroll: false });
    }, 0);
    return () => clearTimeout(timer);
  }, [result, copy, router]);

  async function connect() {
    setConnecting(true);
    try {
      const { url } = await api<{ url: string }>("/v1/google/connect", { method: "POST" });
      window.location.assign(url);
    } catch (error) {
      toastError(error, t, copy.connectError);
      setConnecting(false);
    }
  }

  async function update(body: { targetCalendarId?: string; conflictCalendarIds?: string[] }) {
    setSaving(true);
    try {
      setStatus(await api<GoogleStatus>("/v1/google", { method: "PATCH", body }));
      toastSuccess(copy.updated);
    } catch (error) {
      toastError(error, t);
    } finally {
      setSaving(false);
    }
  }

  async function sync() {
    setSyncing(true);
    try {
      setStatus(await api<GoogleStatus>("/v1/google/sync-calendars", { method: "POST" }));
      toastSuccess(copy.synced);
    } catch (error) {
      toastError(error, t);
    } finally {
      setSyncing(false);
    }
  }

  async function disconnect(): Promise<boolean> {
    try {
      await api("/v1/google", { method: "DELETE" });
      setStatus(DISCONNECTED);
      toastSuccess(copy.disconnected);
      router.refresh();
      return true;
    } catch (error) {
      toastError(error, t);
      return false;
    }
  }

  const connectButton = (label: string) => (
    <Button type="button" onClick={connect} disabled={connecting} aria-busy={connecting} className="w-fit">
      {connecting ? <Spinner data-icon="inline-start" /> : <CalendarCheck2 data-icon="inline-start" />}
      {connecting ? copy.connecting : label}
    </Button>
  );

  const writable = status?.calendars.filter((calendar) => WRITABLE.has(calendar.accessRole)) ?? [];
  const conflictIds = status?.calendars.filter((calendar) => calendar.checkConflicts).map((calendar) => calendar.id) ?? [];

  return (
    <Card id="google" className="scroll-mt-6">
      <CardHeader>
        <CardTitle><h2>{copy.title}</h2></CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {status === null ? (
          <LoadError />
        ) : !status.connected ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted-foreground">{copy.notConnected}</p>
            {connectButton(copy.connect)}
          </div>
        ) : (
          <>
            {status.status === "invalid" && (
              <Alert variant="destructive">
                <TriangleAlert />
                <AlertTitle>{copy.invalidTitle}</AlertTitle>
                <AlertDescription>{copy.invalidDescription}</AlertDescription>
                <div className="col-start-2 mt-2">{connectButton(copy.reconnect)}</div>
              </Alert>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-col">
                <span className="text-xs text-muted-foreground">{copy.connectedAs}</span>
                <span className="truncate text-sm font-medium">{status.email}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={sync} disabled={syncing} aria-busy={syncing}>
                  <RefreshCw data-icon="inline-start" className={syncing ? "animate-spin" : undefined} />
                  {syncing ? copy.syncing : copy.sync}
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => setDisconnecting(true)}>
                  <Unplug data-icon="inline-start" />
                  {copy.disconnect}
                </Button>
              </div>
            </div>
            <Separator />
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="google-target">{copy.targetCalendar}</FieldLabel>
                <OptionSelect
                  id="google-target"
                  className="sm:max-w-sm"
                  disabled={saving || writable.length === 0}
                  value={status.targetCalendarId ?? ""}
                  onChange={(value) => update({ targetCalendarId: value })}
                  options={writable.map((calendar) => ({ value: calendar.id, label: calendar.primary ? `${calendar.summary} (${copy.primary})` : calendar.summary }))}
                />
                <FieldDescription>{copy.targetCalendarHint}</FieldDescription>
              </Field>
              <FieldSet>
                <FieldLegend variant="label">{copy.conflicts}</FieldLegend>
                <FieldDescription>{copy.conflictsHint}</FieldDescription>
                <div className="flex flex-col gap-3">
                  {status.calendars.map((calendar) => (
                    <Field key={calendar.id} orientation="horizontal">
                      <Checkbox
                        id={`conflict-${calendar.id}`}
                        checked={calendar.checkConflicts}
                        disabled={saving}
                        onCheckedChange={(checked) =>
                          update({ conflictCalendarIds: checked ? [...conflictIds, calendar.id] : conflictIds.filter((id) => id !== calendar.id) })
                        }
                      />
                      <FieldContent>
                        <FieldLabel htmlFor={`conflict-${calendar.id}`} className="font-normal">
                          <span className="break-all">{calendar.summary}</span>
                          {calendar.primary && <Badge variant="secondary">{copy.primary}</Badge>}
                        </FieldLabel>
                      </FieldContent>
                    </Field>
                  ))}
                </div>
              </FieldSet>
            </FieldGroup>
          </>
        )}
      </CardContent>
      <ConfirmDialog
        open={disconnecting}
        onOpenChange={setDisconnecting}
        title={copy.disconnectTitle}
        description={copy.disconnectDescription}
        confirmLabel={copy.disconnectConfirm}
        onConfirm={disconnect}
      />
    </Card>
  );
}
