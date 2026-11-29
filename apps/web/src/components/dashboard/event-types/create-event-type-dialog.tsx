"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/i18n/client";
import { api, ApiError } from "@/lib/api";
import type { EventType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { fieldErrors, slugify } from "../format";
import { toastError, toastSuccess } from "../notify";
import { SlugInput } from "./slug-input";

const PRESETS = [15, 30, 45, 60];

/** "New event type" button with its create dialog; opens the editor after creating. */
export function NewEventTypeButton({ username, origin }: { username: string; origin: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        <Plus data-icon="inline-start" />
        {t.dashboard.eventTypes.new}
      </Button>
      {open && <CreateEventTypeDialog onClose={() => setOpen(false)} username={username} origin={origin} />}
    </>
  );
}

function CreateEventTypeDialog({ onClose, username, origin }: { onClose: () => void; username: string; origin: string }) {
  const { t } = useI18n();
  const copy = t.dashboard.eventTypes.create;
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [duration, setDuration] = useState(30);
  const [custom, setCustom] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrors({});
    try {
      const created = await api<EventType>("/v1/event-types", {
        method: "POST",
        body: { title: title.trim(), slug: slug || undefined, durationMinutes: duration },
      });
      toastSuccess(copy.success);
      router.push(`/event-types/${created.id}`);
      onClose();
    } catch (error) {
      if (error instanceof ApiError && (error.code === "bad_request" || error.code === "conflict")) {
        const fields = fieldErrors(error.details);
        if (error.code === "conflict" && !fields.slug) fields.slug = error.message;
        setErrors(fields);
        if (Object.keys(fields).length === 0) toastError(error, t);
      } else {
        toastError(error, t);
      }
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(next, details) => {
        if (!next && busy) details.cancel();
        else if (!next) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>
        <form id="create-event-type" onSubmit={submit} noValidate>
          <FieldGroup>
            <Field data-invalid={!!errors.title || undefined}>
              <FieldLabel htmlFor="event-type-title">{copy.name}</FieldLabel>
              <Input
                id="event-type-title"
                value={title}
                required
                maxLength={120}
                autoFocus
                placeholder={copy.namePlaceholder}
                aria-invalid={!!errors.title || undefined}
                onChange={(event) => {
                  setTitle(event.target.value);
                  if (!slugTouched) setSlug(slugify(event.target.value));
                }}
              />
              {errors.title && <FieldError>{errors.title}</FieldError>}
            </Field>
            <Field data-invalid={!!errors.slug || undefined}>
              <FieldLabel htmlFor="event-type-slug">{copy.slug}</FieldLabel>
              <SlugInput
                id="event-type-slug"
                prefix={`${origin}/${username}/`}
                value={slug}
                invalid={!!errors.slug}
                onChange={(value) => {
                  setSlugTouched(true);
                  setSlug(value);
                }}
              />
              {errors.slug && <FieldError>{errors.slug}</FieldError>}
            </Field>
            <FieldSet>
              <FieldLegend variant="label">{copy.duration}</FieldLegend>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={copy.duration}>
                {PRESETS.map((minutes) => {
                  const active = !custom && duration === minutes;
                  return (
                    <Button
                      key={minutes}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      variant={active ? "default" : "outline"}
                      size="sm"
                      onClick={() => {
                        setCustom(false);
                        setDuration(minutes);
                      }}
                    >
                      {t.dashboard.shared.minutesShort(minutes)}
                    </Button>
                  );
                })}
                <Button type="button" role="radio" aria-checked={custom} variant={custom ? "default" : "outline"} size="sm" onClick={() => setCustom(true)}>
                  {copy.custom}
                </Button>
              </div>
              {custom && (
                <Field orientation="horizontal" data-invalid={!!errors.durationMinutes || undefined} className="w-auto">
                  <Input
                    id="event-type-duration"
                    type="number"
                    inputMode="numeric"
                    min={5}
                    max={480}
                    className="w-24"
                    value={Number.isFinite(duration) ? duration : ""}
                    aria-label={copy.customMinutes}
                    aria-invalid={!!errors.durationMinutes || undefined}
                    onChange={(event) => setDuration(event.target.valueAsNumber)}
                  />
                  <FieldLabel htmlFor="event-type-duration" className="font-normal text-muted-foreground">{copy.customMinutes}</FieldLabel>
                </Field>
              )}
              {errors.durationMinutes && <FieldError>{errors.durationMinutes}</FieldError>}
            </FieldSet>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            {t.dashboard.shared.cancel}
          </Button>
          <Button type="submit" form="create-event-type" disabled={busy || !title.trim()} aria-busy={busy} className={cn(busy && "cursor-progress")}>
            {busy && <Spinner data-icon="inline-start" />}
            {busy ? t.dashboard.shared.creating : t.dashboard.shared.create}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
