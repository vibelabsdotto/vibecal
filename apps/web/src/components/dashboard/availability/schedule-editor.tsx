"use client";

import { ArrowLeft, MoreHorizontal, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/i18n/client";
import { api, ApiError } from "@/lib/api";
import type { Schedule, ScheduleOverride, ScheduleRule, User } from "@/lib/types";
import { ConfirmDialog } from "../confirm-dialog";
import { fieldErrors, firstInvalidInterval, toHHMM, toMinutes, type Interval } from "../format";
import { toastError, toastFailure, toastSuccess } from "../notify";
import { TimeZoneSelect } from "../time-zone-select";
import { DateOverrides, type Override } from "./date-overrides";
import { WeeklyEditor, type Week } from "./weekly-editor";

type Form = { name: string; timeZone: string; isDefault: boolean; week: Week; overrides: Override[] };

const byStart = (a: Interval, b: Interval) => a.start - b.start;

function toForm(schedule: Schedule): Form {
  const week: Week = Array.from({ length: 7 }, () => []);
  for (const rule of schedule.rules) week[rule.weekday].push({ start: toMinutes(rule.start), end: toMinutes(rule.end) });
  week.forEach((day) => day.sort(byStart));
  const byDate = new Map<string, Interval[]>();
  for (const override of schedule.overrides) {
    const list = byDate.get(override.date) ?? [];
    if (override.start !== null && override.end !== null) list.push({ start: toMinutes(override.start), end: toMinutes(override.end) });
    byDate.set(override.date, list);
  }
  return {
    name: schedule.name,
    timeZone: schedule.timeZone,
    isDefault: schedule.isDefault,
    week,
    overrides: [...byDate.entries()].map(([date, intervals]) => ({ date, intervals: intervals.sort(byStart) })),
  };
}

/** Contract PUT body plus the weekday of each rule index (to place API field errors). */
function toPayload(form: Form) {
  const rules: ScheduleRule[] = [];
  const ruleDays: number[] = [];
  form.week.forEach((intervals, weekday) =>
    [...intervals].sort(byStart).forEach((interval) => {
      rules.push({ weekday, start: toHHMM(interval.start), end: toHHMM(interval.end) });
      ruleDays.push(weekday);
    }),
  );
  const overrides: ScheduleOverride[] = [...form.overrides]
    .sort((a, b) => a.date.localeCompare(b.date))
    .flatMap((override): ScheduleOverride[] =>
      override.intervals.length === 0
        ? [{ date: override.date, start: null, end: null }]
        : [...override.intervals].sort(byStart).map((interval) => ({ date: override.date, start: toHHMM(interval.start), end: toHHMM(interval.end) })),
    );
  return { body: { name: form.name.trim(), timeZone: form.timeZone, isDefault: form.isDefault, rules, overrides }, ruleDays };
}

/** Schedule editor: weekly hours, date overrides, name, time zone and default flag. Saves with PUT. */
export function ScheduleEditor({ initial, user }: { initial: Schedule; user: User }) {
  const { t } = useI18n();
  const copy = t.dashboard.availability.editor;
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [form, setForm] = useState<Form>(() => toForm(initial));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [errorDays, setErrorDays] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const dirty = useMemo(() => JSON.stringify(toPayload(toForm(saved)).body) !== JSON.stringify(toPayload(form).body), [saved, form]);
  const locallyInvalid = form.week.some((day) => firstInvalidInterval(day) !== -1) || !form.name.trim();

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((current) => ({ ...current, [key]: value }));

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || locallyInvalid) return;
    setBusy(true);
    setErrors({});
    setErrorDays(new Set());
    const { body, ruleDays } = toPayload(form);
    try {
      const updated = await api<Schedule>(`/v1/schedules/${encodeURIComponent(saved.id)}`, { method: "PUT", body });
      setSaved(updated);
      setForm(toForm(updated));
      toastSuccess(copy.saved);
      router.refresh();
    } catch (error) {
      if (error instanceof ApiError && error.code === "bad_request") {
        const fields = fieldErrors(error.details);
        setErrors(fields);
        const days = new Set<number>();
        for (const key of Object.keys(fields)) {
          const match = /^rules\.(\d+)/.exec(key);
          if (match && ruleDays[Number(match[1])] !== undefined) days.add(ruleDays[Number(match[1])]);
        }
        setErrorDays(days);
        toastFailure(t.dashboard.shared.validationFailed);
      } else {
        toastError(error, t);
      }
    } finally {
      setBusy(false);
    }
  }

  async function remove(): Promise<boolean> {
    try {
      await api(`/v1/schedules/${encodeURIComponent(saved.id)}`, { method: "DELETE" });
      toastSuccess(t.dashboard.availability.delete.success);
      router.push("/availability");
      router.refresh();
      return true;
    } catch (error) {
      toastError(error, t);
      return false;
    }
  }

  const overrideError = Object.entries(errors).find(([key]) => key.startsWith("overrides"))?.[1];

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <Button variant="ghost" size="sm" className="-ml-2 w-fit" nativeButton={false} render={<Link href="/availability" />}>
          <ArrowLeft data-icon="inline-start" />
          {copy.back}
        </Button>
        <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight break-words">{saved.name}</h1>
            {saved.isDefault && <Badge variant="secondary">{t.dashboard.shared.defaultBadge}</Badge>}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button type="button" variant="ghost" size="icon-sm" aria-label={t.dashboard.shared.actions} />}>
                <MoreHorizontal />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem variant="destructive" disabled={saved.isDefault} onClick={() => setDeleting(true)}>
                  <Trash2 />
                  {t.dashboard.shared.delete}
                </DropdownMenuItem>
                {saved.isDefault && <p className="px-2 py-1.5 text-xs text-muted-foreground">{t.dashboard.availability.delete.defaultHint}</p>}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button type="submit" className="ml-2" disabled={busy || !dirty || locallyInvalid} aria-busy={busy}>
              {busy && <Spinner data-icon="inline-start" />}
              {busy ? t.dashboard.shared.saving : t.dashboard.shared.save}
            </Button>
          </div>
        </header>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle><h2>{copy.weekly}</h2></CardTitle>
              <CardDescription>{copy.weeklyDescription}</CardDescription>
            </CardHeader>
            <CardContent>
              <WeeklyEditor week={form.week} onChange={(week) => set("week", week)} timeFormat={user.timeFormat} weekStart={user.weekStart} errorDays={errorDays} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle><h2>{copy.overrides}</h2></CardTitle>
              <CardDescription>{copy.overridesDescription}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <DateOverrides
                overrides={form.overrides}
                onChange={(overrides) => set("overrides", overrides)}
                timeZone={form.timeZone}
                timeFormat={user.timeFormat}
                weekStart={user.weekStart}
              />
              {overrideError && <p className="text-xs text-destructive" role="alert">{overrideError}</p>}
            </CardContent>
          </Card>
        </div>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle><h2>{copy.settings}</h2></CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field data-invalid={!!errors.name || !form.name.trim() || undefined}>
                <FieldLabel htmlFor="schedule-name">{copy.name}</FieldLabel>
                <Input id="schedule-name" value={form.name} maxLength={120} required aria-invalid={!!errors.name || !form.name.trim() || undefined} onChange={(e) => set("name", e.target.value)} />
                {errors.name && <FieldError>{errors.name}</FieldError>}
              </Field>
              <Field data-invalid={!!errors.timeZone || undefined}>
                <FieldLabel htmlFor="schedule-tz">{copy.timeZone}</FieldLabel>
                <TimeZoneSelect id="schedule-tz" value={form.timeZone} invalid={!!errors.timeZone} onChange={(zone) => set("timeZone", zone)} />
                {errors.timeZone && <FieldError>{errors.timeZone}</FieldError>}
              </Field>
              <Field orientation="horizontal">
                <FieldContent>
                  <FieldLabel htmlFor="schedule-default">{copy.isDefault}</FieldLabel>
                  <FieldDescription>{copy.isDefaultHint}</FieldDescription>
                </FieldContent>
                <Switch id="schedule-default" checked={form.isDefault} disabled={saved.isDefault} onCheckedChange={(checked) => set("isDefault", checked)} />
              </Field>
            </FieldGroup>
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t.dashboard.availability.delete.title}
        description={t.dashboard.availability.delete.description(saved.name)}
        confirmLabel={t.dashboard.availability.delete.confirm}
        onConfirm={remove}
      />
    </form>
  );
}
