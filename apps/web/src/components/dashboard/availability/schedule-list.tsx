"use client";

import { ChevronRight, Clock, Globe, MoreHorizontal, Plus, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/i18n/client";
import { api, ApiError } from "@/lib/api";
import type { Schedule, User } from "@/lib/types";
import { ConfirmDialog } from "../confirm-dialog";
import { fieldErrors, summarizeRules } from "../format";
import { toastError, toastSuccess } from "../notify";

const WORKWEEK = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start: "09:00", end: "17:00" }));

/** "New schedule" button with its name dialog; opens the editor after creating. */
export function NewScheduleButton({ timeZone }: { timeZone: string }) {
  const { t } = useI18n();
  const copy = t.dashboard.availability.create;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const created = await api<Schedule>("/v1/schedules", {
        method: "POST",
        body: { name: name.trim(), timeZone, isDefault: false, rules: WORKWEEK, overrides: [] },
      });
      toastSuccess(copy.success);
      router.push(`/availability/${created.id}`);
      setOpen(false);
    } catch (err) {
      const fields = err instanceof ApiError ? fieldErrors(err.details) : {};
      if (fields.name) setError(fields.name);
      else toastError(err, t);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        onClick={() => {
          setName("");
          setError(null);
          setOpen(true);
        }}
      >
        <Plus data-icon="inline-start" />
        {t.dashboard.availability.new}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next, details) => {
          if (!next && busy) details.cancel();
          else setOpen(next);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{copy.title}</DialogTitle>
            <DialogDescription>{copy.description}</DialogDescription>
          </DialogHeader>
          <form id="create-schedule" onSubmit={submit} noValidate>
            <FieldGroup>
              <Field data-invalid={!!error || undefined}>
                <FieldLabel htmlFor="schedule-new-name">{copy.name}</FieldLabel>
                <Input
                  id="schedule-new-name"
                  value={name}
                  autoFocus
                  required
                  maxLength={120}
                  placeholder={copy.namePlaceholder}
                  aria-invalid={!!error || undefined}
                  onChange={(e) => setName(e.target.value)}
                />
                {error && <FieldError>{error}</FieldError>}
              </Field>
            </FieldGroup>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>{t.dashboard.shared.cancel}</Button>
            <Button type="submit" form="create-schedule" disabled={busy || !name.trim()} aria-busy={busy}>
              {busy && <Spinner data-icon="inline-start" />}
              {busy ? t.dashboard.shared.creating : t.dashboard.shared.create}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Schedules with summary, default badge, set default and delete. */
export function ScheduleList({ initialItems, user }: { initialItems: Schedule[]; user: User }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [deleteTarget, setDeleteTarget] = useState<Schedule | null>(null);

  async function makeDefault(schedule: Schedule) {
    try {
      const updated = await api<Schedule>(`/v1/schedules/${encodeURIComponent(schedule.id)}`, {
        method: "PUT",
        body: { name: schedule.name, timeZone: schedule.timeZone, isDefault: true, rules: schedule.rules, overrides: schedule.overrides },
      });
      setItems((current) => current.map((item) => (item.id === updated.id ? updated : { ...item, isDefault: false })));
      toastSuccess(t.dashboard.availability.defaultSaved(updated.name));
      router.refresh();
    } catch (error) {
      toastError(error, t);
    }
  }

  async function remove(): Promise<boolean> {
    if (!deleteTarget) return false;
    try {
      await api(`/v1/schedules/${encodeURIComponent(deleteTarget.id)}`, { method: "DELETE" });
      setItems((current) => current.filter((item) => item.id !== deleteTarget.id));
      toastSuccess(t.dashboard.availability.delete.success);
      return true;
    } catch (error) {
      toastError(error, t);
      return false;
    }
  }

  if (items.length === 0) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon"><Clock /></EmptyMedia>
          <EmptyTitle>{t.dashboard.availability.empty.title}</EmptyTitle>
          <EmptyDescription>{t.dashboard.availability.empty.description}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent><NewScheduleButton timeZone={user.timeZone} /></EmptyContent>
      </Empty>
    );
  }

  return (
    <>
      <ul className="divide-y rounded-xl bg-card ring-1 ring-foreground/10">
        {items.map((schedule) => (
          <li key={schedule.id} className="relative flex items-center gap-3 p-4 hover:bg-muted/40">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/availability/${schedule.id}`} className="font-medium break-words after:absolute after:inset-0 after:content-['']">
                  {schedule.name}
                </Link>
                {schedule.isDefault && <Badge variant="secondary">{t.dashboard.shared.defaultBadge}</Badge>}
              </div>
              <p className="text-sm text-muted-foreground">
                {summarizeRules(schedule.rules, locale, user.timeFormat, user.weekStart) ?? t.dashboard.availability.noHours}
              </p>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Globe className="size-3" aria-hidden="true" />
                {schedule.timeZone.replaceAll("_", " ")}
              </p>
            </div>
            <div className="relative z-10 flex shrink-0 items-center gap-1">
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`${t.dashboard.shared.actions}: ${schedule.name}`} />}>
                  <MoreHorizontal />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem disabled={schedule.isDefault} onClick={() => makeDefault(schedule)}>
                    <Star />
                    {t.dashboard.availability.setDefault}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" disabled={schedule.isDefault} onClick={() => setDeleteTarget(schedule)}>
                    <Trash2 />
                    {t.dashboard.shared.delete}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
            </div>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t.dashboard.availability.delete.title}
        description={deleteTarget ? t.dashboard.availability.delete.description(deleteTarget.name) : ""}
        confirmLabel={t.dashboard.availability.delete.confirm}
        onConfirm={remove}
      />
    </>
  );
}
