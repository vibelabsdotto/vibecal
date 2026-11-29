"use client";

import { CalendarClock, Clock, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useI18n } from "@/i18n/client";
import { api } from "@/lib/api";
import type { EventType } from "@/lib/types";
import { ConfirmDialog } from "../confirm-dialog";
import { CopyIconButton, OpenIconLink } from "../icon-actions";
import { toastError, toastSuccess } from "../notify";
import { NewEventTypeButton } from "./create-event-type-dialog";

/** Event type list with inline visibility toggle, copy/open link, create and delete. */
export function EventTypesList({ initialItems, username, origin }: { initialItems: EventType[]; username: string; origin: string }) {
  const { t } = useI18n();
  const [items, setItems] = useState(initialItems);
  const [deleteTarget, setDeleteTarget] = useState<EventType | null>(null);
  const [pendingHidden, setPendingHidden] = useState<Set<string>>(new Set());

  async function setHidden(eventType: EventType, hidden: boolean) {
    setPendingHidden((current) => new Set(current).add(eventType.id));
    setItems((current) => current.map((item) => (item.id === eventType.id ? { ...item, hidden } : item)));
    try {
      const updated = await api<EventType>(`/v1/event-types/${encodeURIComponent(eventType.id)}`, { method: "PATCH", body: { hidden } });
      setItems((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      toastSuccess(t.dashboard.eventTypes.hiddenSaved, hidden ? t.dashboard.eventTypes.hiddenOn : t.dashboard.eventTypes.hiddenOff);
    } catch (error) {
      setItems((current) => current.map((item) => (item.id === eventType.id ? { ...item, hidden: !hidden } : item)));
      toastError(error, t);
    } finally {
      setPendingHidden((current) => {
        const next = new Set(current);
        next.delete(eventType.id);
        return next;
      });
    }
  }

  async function remove(): Promise<boolean> {
    if (!deleteTarget) return false;
    try {
      await api(`/v1/event-types/${encodeURIComponent(deleteTarget.id)}`, { method: "DELETE" });
      setItems((current) => current.filter((item) => item.id !== deleteTarget.id));
      toastSuccess(t.dashboard.eventTypes.delete.success);
      return true;
    } catch (error) {
      toastError(error, t);
      return false;
    }
  }

  return (
    <>
      {items.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon"><CalendarClock /></EmptyMedia>
            <EmptyTitle>{t.dashboard.eventTypes.empty.title}</EmptyTitle>
            <EmptyDescription>{t.dashboard.eventTypes.empty.description}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent><NewEventTypeButton username={username} origin={origin} /></EmptyContent>
        </Empty>
      ) : (
        <ul className="divide-y rounded-xl bg-card ring-1 ring-foreground/10">
          {items.map((eventType) => (
            <li key={eventType.id} className="flex items-center gap-3 p-4">
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <Link href={`/event-types/${eventType.id}`} className="min-w-0 font-medium break-words underline-offset-3 hover:underline">
                    {eventType.title}
                  </Link>
                  {eventType.hidden && <Badge variant="outline">{t.dashboard.shared.hidden}</Badge>}
                </div>
                <div className="flex min-w-0 items-center gap-2">
                  <Badge variant="secondary">
                    <Clock data-icon="inline-start" />
                    {t.dashboard.shared.minutesShort(eventType.durationMinutes)}
                  </Badge>
                  <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">/{username}/{eventType.slug}</span>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Switch
                        className="mr-2"
                        checked={!eventType.hidden}
                        disabled={pendingHidden.has(eventType.id)}
                        onCheckedChange={(checked) => setHidden(eventType, !checked)}
                        aria-label={t.dashboard.eventTypes.visibleLabel(eventType.title)}
                      />
                    }
                  />
                  <TooltipContent>{eventType.hidden ? t.dashboard.eventTypes.hiddenOn : t.dashboard.eventTypes.hiddenOff}</TooltipContent>
                </Tooltip>
                <span className="hidden sm:contents">
                  <CopyIconButton text={eventType.bookingUrl || `${origin}/${username}/${eventType.slug}`} />
                  <OpenIconLink href={eventType.bookingUrl || `${origin}/${username}/${eventType.slug}`} />
                </span>
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`${t.dashboard.shared.actions}: ${eventType.title}`} />}>
                    <MoreHorizontal />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    <DropdownMenuItem render={<Link href={`/event-types/${eventType.id}`} />}>
                      <Pencil />
                      {t.dashboard.shared.edit}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="sm:hidden"
                      onClick={() => navigator.clipboard.writeText(eventType.bookingUrl).then(() => toastSuccess(t.dashboard.shared.linkCopied), (error: unknown) => toastError(error, t, t.common.ui.copyFailed))}
                    >
                      {t.dashboard.shared.copyLink}
                    </DropdownMenuItem>
                    <DropdownMenuItem className="sm:hidden" render={<a href={eventType.bookingUrl} target="_blank" rel="noreferrer" />}>
                      {t.dashboard.shared.openInNewTab}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onClick={() => setDeleteTarget(eventType)}>
                      <Trash2 />
                      {t.dashboard.shared.delete}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t.dashboard.eventTypes.delete.title}
        description={deleteTarget ? t.dashboard.eventTypes.delete.description(deleteTarget.title) : ""}
        confirmLabel={t.dashboard.eventTypes.delete.confirm}
        onConfirm={remove}
      />
    </>
  );
}
