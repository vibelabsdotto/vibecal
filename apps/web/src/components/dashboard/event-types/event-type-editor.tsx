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
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/i18n/client";
import { api, ApiError } from "@/lib/api";
import type { EventType, Schedule } from "@/lib/types";
import { ConfirmDialog } from "../confirm-dialog";
import { fieldErrors, joinDuration, splitDuration, type DurationUnit } from "../format";
import { CopyIconButton, OpenIconLink } from "../icon-actions";
import { toastError, toastFailure, toastSuccess } from "../notify";
import { OptionSelect } from "../option-select";
import { SlugInput } from "./slug-input";

const INTERVALS = [5, 10, 15, 20, 30, 45, 60, 90, 120];
const BUFFERS = [0, 5, 10, 15, 20, 30, 45, 60, 90, 120];
const DEFAULT_SCHEDULE = "default";
const SAME_AS_DURATION = "duration";

const API_FIELD: Record<keyof Form, string> = {
  title: "title",
  slug: "slug",
  description: "description",
  duration: "durationMinutes",
  scheduleId: "scheduleId",
  slotInterval: "slotIntervalMinutes",
  bufferBefore: "bufferBeforeMinutes",
  bufferAfter: "bufferAfterMinutes",
  notice: "minimumNoticeMinutes",
  noticeUnit: "minimumNoticeMinutes",
  bookingWindow: "bookingWindowDays",
  hidden: "hidden",
};

type Form = {
  title: string;
  slug: string;
  description: string;
  duration: string;
  scheduleId: string;
  slotInterval: string;
  bufferBefore: string;
  bufferAfter: string;
  notice: string;
  noticeUnit: DurationUnit;
  bookingWindow: string;
  hidden: boolean;
};

function toForm(eventType: EventType): Form {
  const notice = splitDuration(eventType.minimumNoticeMinutes);
  return {
    title: eventType.title,
    slug: eventType.slug,
    description: eventType.description,
    duration: String(eventType.durationMinutes),
    scheduleId: eventType.scheduleId ?? DEFAULT_SCHEDULE,
    slotInterval: eventType.slotIntervalMinutes === null ? SAME_AS_DURATION : String(eventType.slotIntervalMinutes),
    bufferBefore: String(eventType.bufferBeforeMinutes),
    bufferAfter: String(eventType.bufferAfterMinutes),
    notice: String(notice.value),
    noticeUnit: notice.unit,
    bookingWindow: String(eventType.bookingWindowDays),
    hidden: eventType.hidden,
  };
}

function toPayload(form: Form) {
  return {
    title: form.title.trim(),
    slug: form.slug,
    description: form.description,
    durationMinutes: Number(form.duration),
    scheduleId: form.scheduleId === DEFAULT_SCHEDULE ? null : form.scheduleId,
    slotIntervalMinutes: form.slotInterval === SAME_AS_DURATION ? null : Number(form.slotInterval),
    bufferBeforeMinutes: Number(form.bufferBefore),
    bufferAfterMinutes: Number(form.bufferAfter),
    minimumNoticeMinutes: joinDuration(Number(form.notice), form.noticeUnit),
    bookingWindowDays: Number(form.bookingWindow),
    hidden: form.hidden,
  };
}

const withValue = (values: number[], current: string) =>
  current && !values.includes(Number(current)) && /^\d+$/.test(current) ? [...values, Number(current)].sort((a, b) => a - b) : values;

/** Editor for one event type: general details and advanced booking rules. */
export function EventTypeEditor({ initial, schedules, username }: { initial: EventType; schedules: Schedule[]; username: string }) {
  const { t } = useI18n();
  const copy = t.dashboard.eventTypes.editor;
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [form, setForm] = useState<Form>(() => toForm(initial));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const dirty = useMemo(() => JSON.stringify(toForm(saved)) !== JSON.stringify(form), [saved, form]);
  const prefix = saved.bookingUrl.slice(0, saved.bookingUrl.length - saved.slug.length) || `/${username}/`;
  const defaultSchedule = schedules.find((schedule) => schedule.isDefault);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    const field = API_FIELD[key];
    setErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };
  const error = (key: string) => errors[key];

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrors({});
    try {
      const updated = await api<EventType>(`/v1/event-types/${encodeURIComponent(saved.id)}`, { method: "PATCH", body: toPayload(form) });
      setSaved(updated);
      setForm(toForm(updated));
      toastSuccess(copy.saved);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError && (err.code === "bad_request" || err.code === "conflict")) {
        const fields = fieldErrors(err.details);
        if (err.code === "conflict" && !fields.slug) fields.slug = err.message;
        setErrors(fields);
        toastFailure(t.dashboard.shared.validationFailed);
      } else {
        toastError(err, t);
      }
    } finally {
      setBusy(false);
    }
  }

  async function remove(): Promise<boolean> {
    try {
      await api(`/v1/event-types/${encodeURIComponent(saved.id)}`, { method: "DELETE" });
      toastSuccess(t.dashboard.eventTypes.delete.success);
      router.push("/event-types");
      router.refresh();
      return true;
    } catch (err) {
      toastError(err, t);
      return false;
    }
  }

  const minutesOptions = (values: number[]) => values.map((value) => ({ value: String(value), label: t.dashboard.shared.minutesShort(value) }));

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <Button variant="ghost" size="sm" className="-ml-2 w-fit" nativeButton={false} render={<Link href="/event-types" />}>
          <ArrowLeft data-icon="inline-start" />
          {copy.back}
        </Button>
        <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight break-words">{saved.title}</h1>
              {saved.hidden && <Badge variant="outline">{t.dashboard.shared.hidden}</Badge>}
            </div>
            <p className="truncate font-mono text-xs text-muted-foreground">/{username}/{saved.slug}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <CopyIconButton text={saved.bookingUrl} />
            <OpenIconLink href={saved.bookingUrl} label={copy.preview} />
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button type="button" variant="ghost" size="icon-sm" aria-label={t.dashboard.shared.actions} />}>
                <MoreHorizontal />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem variant="destructive" onClick={() => setDeleting(true)}>
                  <Trash2 />
                  {t.dashboard.shared.delete}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button type="submit" className="ml-2" disabled={busy || !dirty} aria-busy={busy}>
              {busy && <Spinner data-icon="inline-start" />}
              {busy ? t.dashboard.shared.saving : t.dashboard.shared.save}
            </Button>
          </div>
        </header>
      </div>

      <Card>
        <CardHeader>
          <CardTitle><h2>{copy.general}</h2></CardTitle>
          <CardDescription>{copy.generalDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field data-invalid={!!error("title") || undefined}>
              <FieldLabel htmlFor="et-title">{copy.titleLabel}</FieldLabel>
              <Input id="et-title" value={form.title} maxLength={120} required aria-invalid={!!error("title") || undefined} onChange={(e) => set("title", e.target.value)} />
              {error("title") && <FieldError>{error("title")}</FieldError>}
            </Field>
            <Field data-invalid={!!error("slug") || undefined}>
              <FieldLabel htmlFor="et-slug">{copy.slug}</FieldLabel>
              <SlugInput id="et-slug" prefix={prefix} value={form.slug} invalid={!!error("slug")} onChange={(value) => set("slug", value)} />
              {error("slug") && <FieldError>{error("slug")}</FieldError>}
            </Field>
            <Field data-invalid={!!error("description") || undefined}>
              <FieldLabel htmlFor="et-description">{copy.description}</FieldLabel>
              <Textarea
                id="et-description"
                value={form.description}
                maxLength={2000}
                rows={4}
                placeholder={copy.descriptionPlaceholder}
                aria-invalid={!!error("description") || undefined}
                onChange={(e) => set("description", e.target.value)}
              />
              {error("description") && <FieldError>{error("description")}</FieldError>}
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field data-invalid={!!error("durationMinutes") || undefined}>
                <FieldLabel htmlFor="et-duration">{copy.duration}</FieldLabel>
                <MinutesInput id="et-duration" value={form.duration} min={5} max={480} suffix={copy.minutes} invalid={!!error("durationMinutes")} onChange={(v) => set("duration", v)} />
                {error("durationMinutes") && <FieldError>{error("durationMinutes")}</FieldError>}
              </Field>
              <Field data-invalid={!!error("scheduleId") || undefined}>
                <FieldLabel htmlFor="et-schedule">{copy.schedule}</FieldLabel>
                <OptionSelect
                  id="et-schedule"
                  value={form.scheduleId}
                  invalid={!!error("scheduleId")}
                  onChange={(value) => set("scheduleId", value)}
                  options={[
                    { value: DEFAULT_SCHEDULE, label: copy.scheduleDefault(defaultSchedule?.name ?? "–") },
                    ...schedules.map((schedule) => ({ value: schedule.id, label: schedule.name })),
                  ]}
                />
                <FieldDescription>{copy.scheduleHint}</FieldDescription>
                {error("scheduleId") && <FieldError>{error("scheduleId")}</FieldError>}
              </Field>
            </div>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle><h2>{copy.advanced}</h2></CardTitle>
          <CardDescription>{copy.advancedDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field data-invalid={!!error("slotIntervalMinutes") || undefined}>
                <FieldLabel htmlFor="et-interval">{copy.slotInterval}</FieldLabel>
                <OptionSelect
                  id="et-interval"
                  value={form.slotInterval}
                  invalid={!!error("slotIntervalMinutes")}
                  onChange={(value) => set("slotInterval", value)}
                  options={[{ value: SAME_AS_DURATION, label: copy.slotIntervalDefault }, ...minutesOptions(withValue(INTERVALS, form.slotInterval))]}
                />
                <FieldDescription>{copy.slotIntervalHint}</FieldDescription>
                {error("slotIntervalMinutes") && <FieldError>{error("slotIntervalMinutes")}</FieldError>}
              </Field>
              <Field data-invalid={!!error("minimumNoticeMinutes") || undefined}>
                <FieldLabel htmlFor="et-notice">{copy.minimumNotice}</FieldLabel>
                <div className="flex gap-2">
                  <Input
                    id="et-notice"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    className="w-24"
                    value={form.notice}
                    aria-invalid={!!error("minimumNoticeMinutes") || undefined}
                    onChange={(e) => set("notice", e.target.value)}
                  />
                  <OptionSelect
                    className="flex-1"
                    aria-label={copy.minimumNotice}
                    value={form.noticeUnit}
                    onChange={(value) => set("noticeUnit", value as DurationUnit)}
                    options={(["minutes", "hours", "days"] as const).map((unit) => ({ value: unit, label: copy.units[unit] }))}
                  />
                </div>
                <FieldDescription>{copy.minimumNoticeHint}</FieldDescription>
                {error("minimumNoticeMinutes") && <FieldError>{error("minimumNoticeMinutes")}</FieldError>}
              </Field>
              <Field data-invalid={!!error("bufferBeforeMinutes") || undefined}>
                <FieldLabel htmlFor="et-buffer-before">{copy.bufferBefore}</FieldLabel>
                <OptionSelect
                  id="et-buffer-before"
                  value={form.bufferBefore}
                  invalid={!!error("bufferBeforeMinutes")}
                  onChange={(value) => set("bufferBefore", value)}
                  options={minutesOptions(withValue(BUFFERS, form.bufferBefore))}
                />
                {error("bufferBeforeMinutes") && <FieldError>{error("bufferBeforeMinutes")}</FieldError>}
              </Field>
              <Field data-invalid={!!error("bufferAfterMinutes") || undefined}>
                <FieldLabel htmlFor="et-buffer-after">{copy.bufferAfter}</FieldLabel>
                <OptionSelect
                  id="et-buffer-after"
                  value={form.bufferAfter}
                  invalid={!!error("bufferAfterMinutes")}
                  onChange={(value) => set("bufferAfter", value)}
                  options={minutesOptions(withValue(BUFFERS, form.bufferAfter))}
                />
                {error("bufferAfterMinutes") && <FieldError>{error("bufferAfterMinutes")}</FieldError>}
              </Field>
              <Field data-invalid={!!error("bookingWindowDays") || undefined}>
                <FieldLabel htmlFor="et-window">{copy.bookingWindow}</FieldLabel>
                <MinutesInput id="et-window" value={form.bookingWindow} min={1} max={365} suffix={copy.days} invalid={!!error("bookingWindowDays")} onChange={(v) => set("bookingWindow", v)} />
                <FieldDescription>{copy.bookingWindowHint}</FieldDescription>
                {error("bookingWindowDays") && <FieldError>{error("bookingWindowDays")}</FieldError>}
              </Field>
            </div>
            <Field orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor="et-hidden">{copy.hidden}</FieldLabel>
                <FieldDescription>{copy.hiddenHint}</FieldDescription>
              </FieldContent>
              <Switch id="et-hidden" checked={form.hidden} onCheckedChange={(checked) => set("hidden", checked)} />
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t.dashboard.eventTypes.delete.title}
        description={t.dashboard.eventTypes.delete.description(saved.title)}
        confirmLabel={t.dashboard.eventTypes.delete.confirm}
        onConfirm={remove}
      />
    </form>
  );
}

function MinutesInput({
  id,
  value,
  min,
  max,
  suffix,
  invalid,
  onChange,
}: {
  id: string;
  value: string;
  min: number;
  max: number;
  suffix: string;
  invalid?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <InputGroup>
      <InputGroupInput
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        aria-invalid={invalid || undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupText>{suffix}</InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  );
}
